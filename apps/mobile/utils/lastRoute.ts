import type { Href } from 'expo-router'
import { z } from 'zod'

import {
  ARK_ACCOUNT_ROUTE,
  AUTHENTICATED_ROUTE_GROUP,
  BITCOIN_ACCOUNT_ROUTE,
  ECASH_ACCOUNT_ROUTE,
  HOME_ROUTE,
  LAST_ROUTE_DENYLIST,
  LAST_ROUTE_MAX_HISTORY_LENGTH,
  LAST_ROUTE_MAX_PARAM_COUNT,
  LAST_ROUTE_MAX_PARAM_LENGTH,
  LAST_ROUTE_MAX_PATHNAME_LENGTH,
  LAST_ROUTE_MAX_STORAGE_LENGTH,
  NOSTR_IDENTITY_ROUTE,
  TABS_ROUTE_PREFIX
} from '@/constants/navigation'
import { DEFAULT_TAB_SEGMENT } from '@/types/navigation/tabs'
import type { TabSegment } from '@/types/navigation/tabs'
import { isTabSegment } from '@/utils/tabSegment'

const INTERNAL_PATHNAME = /^\/[\w\-[\]/]*$/
const DYNAMIC_SEGMENT = /^\[(\w+)\]$/
const GROUP_SEGMENT = /^\(.*\)$/
const INTERNAL_ROOT_ROUTE_NAME = '__root'
const INTERNAL_PARAM_PREFIX = '__internal'
const INTERNAL_GESTURE_PARAM = 'internal_gestureEnabled'

const LastRouteSchema = z.object({
  params: z
    .record(z.string(), z.string().max(LAST_ROUTE_MAX_PARAM_LENGTH))
    .refine(
      (params) => Object.keys(params).length <= LAST_ROUTE_MAX_PARAM_COUNT
    ),
  pathname: z.string().max(LAST_ROUTE_MAX_PATHNAME_LENGTH)
})

const TabSegmentSchema = z.string().refine(isTabSegment)

const LastRouteHistorySchema = z.object({
  routes: z.array(LastRouteSchema).max(LAST_ROUTE_MAX_HISTORY_LENGTH),
  tab: TabSegmentSchema.optional()
})

type LastRoute = z.infer<typeof LastRouteSchema>

type LastRouteHistory = z.infer<typeof LastRouteHistorySchema>

/** A stored route that passed every restore check, typed for the router. */
type RestorableRoute = LastRoute & Extract<Href, object>

type RestorableRouteHistory = {
  routes: RestorableRoute[]
  tab?: TabSegment
}

type NavigationRouteLike = {
  name: string
  params?: Readonly<object>
  state?: NavigationStateLike
}

type NavigationStateLike = {
  index?: number
  routes: readonly NavigationRouteLike[]
  type?: string
}

type RouteOwnership = {
  accountIds: string[]
  arkAccountIds: string[]
  ecashAccountIds: string[]
  identityNpubs: string[]
}

type SearchParams = Record<string, string | string[] | undefined>

const OWNERSHIP_RULES: {
  route: string
  param: string
  knownValues: (ownership: RouteOwnership) => string[]
}[] = [
  {
    knownValues: (ownership) => ownership.accountIds,
    param: 'id',
    route: BITCOIN_ACCOUNT_ROUTE
  },
  {
    knownValues: (ownership) => ownership.arkAccountIds,
    param: 'id',
    route: ARK_ACCOUNT_ROUTE
  },
  {
    knownValues: (ownership) => ownership.ecashAccountIds,
    param: 'id',
    route: ECASH_ACCOUNT_ROUTE
  },
  {
    knownValues: (ownership) => ownership.identityNpubs,
    param: 'npub',
    route: NOSTR_IDENTITY_ROUTE
  }
]

function isAuthenticatedRoute(segments: readonly string[]) {
  return segments[0] === AUTHENTICATED_ROUTE_GROUP
}

/** Route template (route groups stripped) plus the string search params. */
function routeFromSegments(
  segments: readonly string[],
  searchParams: SearchParams
): LastRoute {
  const pathname = `/${segments
    .filter((segment) => !GROUP_SEGMENT.test(segment))
    .join('/')}`
  const params: Record<string, string> = {}
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === 'string') {
      params[key] = value
    }
  }
  return { params, pathname }
}

function serializeHref(route: LastRoute) {
  return JSON.stringify(route)
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function parseHref(raw: string | null): LastRoute | null {
  if (!raw) {
    return null
  }
  const result = LastRouteSchema.safeParse(parseJson(raw))
  return result.success ? result.data : null
}

function isUnderRoute(pathname: string, route: string) {
  return pathname === route || pathname.startsWith(`${route}/`)
}

function isInternalPathname(pathname: string) {
  return INTERNAL_PATHNAME.test(pathname) && !pathname.includes('//')
}

function hasEveryDynamicParam(route: LastRoute) {
  return route.pathname.split('/').every((segment) => {
    const match = DYNAMIC_SEGMENT.exec(segment)
    return !match || Boolean(route.params[match[1]])
  })
}

function isOwnedRoute(route: LastRoute, ownership: RouteOwnership) {
  return OWNERSHIP_RULES.every(
    ({ route: ownedRoute, param, knownValues }) =>
      !isUnderRoute(route.pathname, ownedRoute) ||
      knownValues(ownership).includes(route.params[param])
  )
}

function isRestorableRoute(
  route: LastRoute,
  ownership: RouteOwnership
): route is RestorableRoute {
  if (!isInternalPathname(route.pathname) || route.pathname === HOME_ROUTE) {
    return false
  }
  if (
    LAST_ROUTE_DENYLIST.some((denied) => isUnderRoute(route.pathname, denied))
  ) {
    return false
  }
  return hasEveryDynamicParam(route) && isOwnedRoute(route, ownership)
}

function isInternalNavParam(key: string) {
  return key.startsWith(INTERNAL_PARAM_PREFIX) || key === INTERNAL_GESTURE_PARAM
}

function collectRouteParts(entry: NavigationRouteLike): {
  params: Record<string, string>
  segments: string[]
} {
  const ownSegments = entry.name.replace(/^\/+/, '').split('/').filter(Boolean)
  const ownParams: Record<string, string> = {}
  if (entry.params) {
    for (const [key, value] of Object.entries(entry.params)) {
      if (isInternalNavParam(key)) {
        continue
      }
      if (typeof value === 'string') {
        ownParams[key] = value
      } else if (typeof value === 'number' && Number.isFinite(value)) {
        ownParams[key] = String(value)
      }
    }
  }
  const nested = entry.state
  if (!nested || nested.routes.length === 0) {
    return { params: ownParams, segments: ownSegments }
  }
  const nestedIndex = nested.index ?? nested.routes.length - 1
  const child = nested.routes[nestedIndex]
  if (!child) {
    return { params: ownParams, segments: ownSegments }
  }
  const childParts = collectRouteParts(child)
  return {
    params: { ...ownParams, ...childParts.params },
    segments: [...ownSegments, ...childParts.segments]
  }
}

function routeFromNavigationRoute(entry: NavigationRouteLike): LastRoute {
  const { params, segments } = collectRouteParts(entry)
  const normalizedSegments =
    segments.at(-1) === 'index' ? segments.slice(0, -1) : segments
  return routeFromSegments(normalizedSegments, params)
}

function activeRouteOf(
  state: NavigationStateLike | undefined
): NavigationRouteLike | undefined {
  if (!state || state.routes.length === 0) {
    return undefined
  }
  const index = state.index ?? state.routes.length - 1
  return state.routes[index]
}

function findActiveTabRoute(
  state: NavigationStateLike | undefined
): NavigationRouteLike | undefined {
  const active = activeRouteOf(state)
  if (!active) {
    return undefined
  }
  if (isTabSegment(active.name)) {
    return active
  }
  return findActiveTabRoute(active.state)
}

/**
 * Extracts the active tab and its stack entries (oldest to newest) from Expo
 * Router's root state. Returns null outside the authenticated group so lock
 * screens do not overwrite the stored history.
 */
function historyFromNavigationState(
  rootState: NavigationStateLike
): LastRouteHistory | null {
  const top = activeRouteOf(rootState)
  if (!top) {
    return null
  }
  const authRoute =
    top.name === INTERNAL_ROOT_ROUTE_NAME ? activeRouteOf(top.state) : top
  if (!authRoute || authRoute.name !== AUTHENTICATED_ROUTE_GROUP) {
    return null
  }
  const tabRoute = findActiveTabRoute(authRoute.state)
  if (!tabRoute || !isTabSegment(tabRoute.name)) {
    return null
  }
  const stackState = tabRoute.state
  if (!stackState || stackState.routes.length === 0) {
    return { routes: [], tab: tabRoute.name }
  }
  const topIndex = stackState.index ?? stackState.routes.length - 1
  const routes = stackState.routes
    .slice(0, topIndex + 1)
    .map(routeFromNavigationRoute)
    .filter((route) => route.pathname !== HOME_ROUTE)
  return { routes, tab: tabRoute.name }
}

function tabFromSegments(segments: readonly string[]): TabSegment | undefined {
  return segments.find(isTabSegment)
}

function tabHomeRoute(tab?: TabSegment): Href {
  if (!tab || tab === DEFAULT_TAB_SEGMENT) {
    return HOME_ROUTE
  }
  return `${TABS_ROUTE_PREFIX}/${tab}`
}

function serializeLastRouteHistory(history: LastRouteHistory): string {
  const capped: LastRouteHistory = {
    ...(history.tab ? { tab: history.tab } : {}),
    routes: history.routes.slice(-LAST_ROUTE_MAX_HISTORY_LENGTH)
  }
  const serialized = JSON.stringify(capped)
  if (
    serialized.length <= LAST_ROUTE_MAX_STORAGE_LENGTH ||
    capped.routes.length <= 1
  ) {
    return serialized
  }
  return serializeLastRouteHistory({
    ...capped,
    routes: capped.routes.slice(1)
  })
}

function parseLastRouteHistory(raw: string | null): LastRouteHistory | null {
  if (!raw) {
    return null
  }
  const parsed = parseJson(raw)
  const historyResult = LastRouteHistorySchema.safeParse(parsed)
  if (historyResult.success) {
    return historyResult.data
  }
  const legacyResult = LastRouteSchema.safeParse(parsed)
  if (legacyResult.success) {
    return { routes: [legacyResult.data] }
  }
  return null
}

/**
 * Validates a stored history before restoring it. If the top screen itself is
 * no longer restorable (denylisted, deleted account, invalid), the whole
 * restore is dropped so sensitive flows still start over at home.
 */
function resolveRestorableHistory(
  history: LastRouteHistory,
  ownership: RouteOwnership
): RestorableRouteHistory | null {
  if (history.routes.length === 0) {
    if (history.tab && history.tab !== DEFAULT_TAB_SEGMENT) {
      return { routes: [], tab: history.tab }
    }
    return null
  }
  const topRoute = history.routes.at(-1)
  if (!topRoute || !isRestorableRoute(topRoute, ownership)) {
    return null
  }
  const ancestors = history.routes
    .slice(0, -1)
    .filter((route): route is RestorableRoute =>
      isRestorableRoute(route, ownership)
    )
  return {
    routes: [...ancestors, topRoute],
    ...(history.tab ? { tab: history.tab } : {})
  }
}

export {
  historyFromNavigationState,
  isAuthenticatedRoute,
  isRestorableRoute,
  type LastRoute,
  type LastRouteHistory,
  type NavigationRouteLike,
  type NavigationStateLike,
  parseHref,
  parseLastRouteHistory,
  resolveRestorableHistory,
  type RestorableRoute,
  type RestorableRouteHistory,
  routeFromSegments,
  type RouteOwnership,
  serializeHref,
  serializeLastRouteHistory,
  tabFromSegments,
  tabHomeRoute
}
