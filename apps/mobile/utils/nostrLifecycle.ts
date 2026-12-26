import type NDK from '@nostr-dev-kit/ndk'
import { addEventListener as addNetInfoListener } from '@react-native-community/netinfo'
import type { NetInfoState } from '@react-native-community/netinfo'
import { AppState } from 'react-native'
import type { AppStateStatus, NativeEventSubscription } from 'react-native'

import { findNdkForRelays } from '@/api/ndkRegistry'
import { reconnectNdkForRelays } from '@/api/nostr'
import { subscribeRelayReconnects } from '@/api/nostrRelayHealth'
import { NOSTR_RELAY_RECONNECT_RESTART_DELAY_MS } from '@/constants/nostr'
import { queryClient } from '@/lib/queryClient'
import { useAccountsStore } from '@/store/accounts'
import { useNostrStore } from '@/store/nostr'
import { isServiceAllowed } from '@/store/serviceAccess'
import { isReadyForSync, nostrSyncService } from '@/utils/nostrSyncService'

type NostrLifecycleHandler = {
  onActive?: () => void | Promise<void>
  onBackground?: () => void | Promise<void>
  /** A dropped relay of this pool is back, without the REQs it was running. */
  onRelayReconnect?: (ndk: NDK) => void | Promise<void>
}

type NostrResumeRecord = {
  at: number
  restartedAccountIds: string[]
}

type LifecycleListeners = {
  appState?: NativeEventSubscription
  lastAppState?: AppStateStatus
  lastResume?: NostrResumeRecord
  netInfo?: () => void
  relayReconnects?: () => void
  wasOnline?: boolean
}

const handlers = new Set<NostrLifecycleHandler>()
const listeners: LifecycleListeners = {}
const reconnectTimers = new Map<NDK, ReturnType<typeof setTimeout>>()

function isAppStateStatus(
  value: string | null | undefined
): value is AppStateStatus {
  return (
    value === 'active' ||
    value === 'background' ||
    value === 'inactive' ||
    value === 'extension' ||
    value === 'unknown'
  )
}

/**
 * Lets another nostr pipeline (e.g. identity chat) react to the app coming
 * back or going to background. Returns the unregister function.
 */
function registerNostrLifecycleHandler(
  handler: NostrLifecycleHandler
): () => void {
  handlers.add(handler)
  return () => {
    handlers.delete(handler)
  }
}

/**
 * Sockets can die silently while suspended, and NDK re-opens a dropped socket
 * without re-sending the REQs that were running on it (a liveness probe on a
 * fresh REQ would still answer). So every sync is re-subscribed; the service
 * re-issues the REQ with since = EOSE cursor (minus the NIP-59 jitter) and
 * already processed wraps are skipped before decrypt, so this is cheap.
 */
async function resumeAccountSync(accountId: string): Promise<boolean> {
  const account = useAccountsStore
    .getState()
    .accounts.find((a) => a.id === accountId)
  if (!isReadyForSync(account) || !isServiceAllowed('nostr', account.network)) {
    return false
  }
  await reconnectNdkForRelays(account.nostr.relays).catch(() => undefined)
  const latestAccount = useAccountsStore
    .getState()
    .accounts.find((a) => a.id === accountId)
  if (
    !isReadyForSync(latestAccount) ||
    !isServiceAllowed('nostr', latestAccount.network)
  ) {
    return false
  }
  await nostrSyncService.restartSync(accountId)
  return nostrSyncService.hasActiveSubscription(accountId)
}

async function resumeAccountSyncSafely(accountId: string): Promise<boolean> {
  try {
    return await resumeAccountSync(accountId)
  } catch {
    return false
  }
}

/**
 * Accounts whose sync gave up after its retries (error, nothing live) get
 * another chance once the app is back or online.
 */
function getErroredAccountIds(): string[] {
  const { syncStatus } = useNostrStore.getState()
  return useAccountsStore
    .getState()
    .accounts.filter(
      (account) =>
        isReadyForSync(account) &&
        syncStatus[account.id]?.status === 'error' &&
        !nostrSyncService.hasActiveSubscription(account.id)
    )
    .map((account) => account.id)
}

async function resumeNostr(): Promise<void> {
  const accountIds = [
    ...new Set([
      ...nostrSyncService.getActiveAccountIds(),
      ...getErroredAccountIds()
    ])
  ]
  const [restarts] = await Promise.all([
    Promise.all(accountIds.map((id) => resumeAccountSyncSafely(id))),
    Promise.all([...handlers].map((handler) => invokeSafely(handler.onActive)))
  ])
  listeners.lastResume = {
    at: Date.now(),
    restartedAccountIds: accountIds.filter((_id, index) => restarts[index])
  }
}

async function invokeSafely(
  handlerStep?: () => void | Promise<void>
): Promise<void> {
  try {
    await handlerStep?.()
  } catch {
    // A failing pipeline handler must not stop the other handlers.
  }
}

function notifyBackground(): void {
  for (const handler of handlers) {
    void invokeSafely(handler.onBackground)
  }
}

function handleAppStateChange(next: AppStateStatus): void {
  const previous = listeners.lastAppState
  listeners.lastAppState = next
  if (next === previous) {
    return
  }
  if (next === 'active') {
    void resumeNostr()
    return
  }
  if (next === 'background') {
    notifyBackground()
  }
}

function handleConnectivityChange(state: NetInfoState): void {
  const online = state.isConnected !== false
  const { wasOnline } = listeners
  listeners.wasOnline = online
  if (online && wasOnline === false) {
    void queryClient.invalidateQueries({
      queryKey: ['nostr', 'identity', 'reachability']
    })
    void resumeNostr()
  }
}

/** Live syncs on this pool that started before its relay came back. */
function getAccountIdsToResubscribe(ndk: NDK, reconnectedAt: number) {
  const { accounts } = useAccountsStore.getState()
  const { syncStatus } = useNostrStore.getState()
  return nostrSyncService.getActiveAccountIds().filter((accountId) => {
    const relays = accounts.find((a) => a.id === accountId)?.nostr?.relays ?? []
    const startedAt = syncStatus[accountId]?.lastSyncAt ?? 0
    return findNdkForRelays(relays) === ndk && startedAt < reconnectedAt
  })
}

async function resubscribeAfterReconnect(
  ndk: NDK,
  reconnectedAt: number
): Promise<void> {
  await Promise.all([
    ...getAccountIdsToResubscribe(ndk, reconnectedAt).map((accountId) =>
      invokeSafely(() => nostrSyncService.restartSync(accountId))
    ),
    ...[...handlers].map((handler) =>
      invokeSafely(() => handler.onRelayReconnect?.(ndk))
    )
  ])
}

function handleRelayReconnect(ndk: NDK): void {
  // Coming back to the foreground re-subscribes everything anyway.
  if (AppState.currentState !== 'active') {
    return
  }
  clearTimeout(reconnectTimers.get(ndk))
  const reconnectedAt = Date.now()
  const timer = setTimeout(() => {
    reconnectTimers.delete(ndk)
    void resubscribeAfterReconnect(ndk, reconnectedAt)
  }, NOSTR_RELAY_RECONNECT_RESTART_DELAY_MS)
  reconnectTimers.set(ndk, timer)
}

function clearReconnectTimers(): void {
  for (const timer of reconnectTimers.values()) {
    clearTimeout(timer)
  }
  reconnectTimers.clear()
}

/** Registers the AppState, NetInfo and relay listeners once per session. */
function startNostrLifecycle(): void {
  if (listeners.appState) {
    return
  }
  const current = AppState.currentState
  if (isAppStateStatus(current)) {
    listeners.lastAppState = current
  }
  listeners.appState = AppState.addEventListener('change', handleAppStateChange)
  listeners.netInfo = addNetInfoListener(handleConnectivityChange)
  listeners.relayReconnects = subscribeRelayReconnects(handleRelayReconnect)
}

function stopNostrLifecycle(): void {
  listeners.appState?.remove()
  listeners.netInfo?.()
  listeners.relayReconnects?.()
  clearReconnectTimers()
  listeners.appState = undefined
  listeners.netInfo = undefined
  listeners.relayReconnects = undefined
  listeners.lastAppState = undefined
  listeners.wasOnline = undefined
}

function getNostrLifecycleDiagnostics() {
  return {
    handlerCount: handlers.size,
    lastResume: listeners.lastResume ?? null,
    running: Boolean(listeners.appState)
  }
}

export {
  getNostrLifecycleDiagnostics,
  registerNostrLifecycleHandler,
  resumeNostr,
  startNostrLifecycle,
  stopNostrLifecycle
}
export type { NostrLifecycleHandler }
