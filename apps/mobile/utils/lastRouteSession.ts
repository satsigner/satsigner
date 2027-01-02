import { router } from 'expo-router'

import { HOME_ROUTE, LAST_ROUTE_STORAGE_KEY } from '@/constants/navigation'
import { deleteItem, getItem, setItem } from '@/storage/encrypted'
import { useAccountsStore } from '@/store/accounts'
import { useArkStore } from '@/store/ark'
import { useAuthStore } from '@/store/auth'
import { useEcashStore } from '@/store/ecash'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { useSettingsStore } from '@/store/settings'
import { DEFAULT_TAB_SEGMENT } from '@/types/navigation/tabs'
import {
  historyFromNavigationState,
  isAuthenticatedRoute,
  parseLastRouteHistory,
  resolveRestorableHistory,
  routeFromSegments,
  serializeLastRouteHistory,
  tabFromSegments,
  tabHomeRoute
} from '@/utils/lastRoute'
import type {
  LastRoute,
  LastRouteHistory,
  NavigationStateLike,
  RestorableRouteHistory,
  RouteOwnership
} from '@/utils/lastRoute'

const WARNING_ROUTE = '/warning'

type CurrentRoute = {
  rootState?: NavigationStateLike
  segments: readonly string[]
  searchParams: Parameters<typeof routeFromSegments>[1]
}

function clearLastRoute(): Promise<void> {
  return deleteItem(LAST_ROUTE_STORAGE_KEY).catch(() => undefined)
}

function isProtectedAccountRoute(
  route: LastRoute,
  protectedIds: ReadonlySet<string>
) {
  const routeAccountId = route.params.id
  return Boolean(routeAccountId && protectedIds.has(routeAccountId))
}

function resolveCurrentHistory({
  rootState,
  searchParams,
  segments
}: CurrentRoute): LastRouteHistory | null {
  if (rootState) {
    return historyFromNavigationState(rootState)
  }
  if (!isAuthenticatedRoute(segments)) {
    return null
  }
  const route = routeFromSegments(segments, searchParams)
  const tab = tabFromSegments(segments)
  return {
    routes: route.pathname === HOME_ROUTE ? [] : [route],
    ...(tab ? { tab } : {})
  }
}

/**
 * Kept in SecureStore, not MMKV: route params carry txids, addresses and
 * npubs. Screens outside the authenticated session (unlock, setPin) leave the
 * stored history alone so backgrounding the PIN screen does not overwrite it.
 */
async function saveLastRoute(current: CurrentRoute) {
  if (!useSettingsStore.getState().reopenLastScreen) {
    await clearLastRoute()
    return
  }
  const history = resolveCurrentHistory(current)
  if (!history) {
    return
  }
  const protectedIds = new Set(
    useAccountsStore
      .getState()
      .accounts.filter((account) => account.passwordProtected)
      .map(({ id }) => id)
  )
  const topRoute = history.routes.at(-1)
  if (topRoute && isProtectedAccountRoute(topRoute, protectedIds)) {
    await clearLastRoute()
    return
  }
  const routes = history.routes.filter(
    (route) => !isProtectedAccountRoute(route, protectedIds)
  )
  if (
    routes.length === 0 &&
    (!history.tab || history.tab === DEFAULT_TAB_SEGMENT)
  ) {
    await clearLastRoute()
    return
  }
  await setItem(
    LAST_ROUTE_STORAGE_KEY,
    serializeLastRouteHistory({
      routes,
      ...(history.tab ? { tab: history.tab } : {})
    })
  ).catch(() => undefined)
}

function getRouteOwnership(): RouteOwnership {
  return {
    accountIds: useAccountsStore
      .getState()
      .accounts.filter((account) => !account.passwordProtected)
      .map(({ id }) => id),
    arkAccountIds: useArkStore.getState().accounts.map(({ id }) => id),
    ecashAccountIds: useEcashStore.getState().accounts.map(({ id }) => id),
    identityNpubs: useNostrIdentityStore
      .getState()
      .identities.map(({ npub }) => npub)
  }
}

/**
 * Reads and clears the stored history. A pending backup restore replaces the
 * accounts after unlock, so routes into them are dropped too.
 */
async function takeRestorableLastHistory(): Promise<RestorableRouteHistory | null> {
  const raw = await getItem(LAST_ROUTE_STORAGE_KEY).catch(() => null)
  await clearLastRoute()
  if (!useSettingsStore.getState().reopenLastScreen) {
    return null
  }
  if (useAuthStore.getState().pendingRecoverData) {
    return null
  }
  const history = parseLastRouteHistory(raw)
  if (!history) {
    return null
  }
  return resolveRestorableHistory(history, getRouteOwnership())
}

/**
 * Rebuilds the active tab root and every restorable screen above it so
 * pressing back walks the prior stack instead of jumping straight home.
 */
async function navigateAfterUnlock(showWarning: boolean) {
  if (showWarning) {
    await clearLastRoute()
    router.replace(WARNING_ROUTE)
    return
  }
  const history = await takeRestorableLastHistory()
  router.replace(tabHomeRoute(history?.tab))
  if (!history) {
    return
  }
  for (const route of history.routes) {
    router.push(route)
  }
}

/**
 * The skipped PIN path never leaves the current screen on a warm resume, so
 * only a fresh start at home reopens the stored history.
 */
async function restoreLastRouteAfterSkippedPin() {
  if (router.canGoBack()) {
    return
  }
  const history = await takeRestorableLastHistory()
  if (!history) {
    return
  }
  if (history.tab && history.tab !== DEFAULT_TAB_SEGMENT) {
    router.replace(tabHomeRoute(history.tab))
  }
  for (const route of history.routes) {
    router.push(route)
  }
}

export {
  clearLastRoute,
  navigateAfterUnlock,
  restoreLastRouteAfterSkippedPin,
  saveLastRoute
}
