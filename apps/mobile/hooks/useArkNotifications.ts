import { useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { AppState } from 'react-native'

import {
  subscribeArkNotifications,
  syncArkWallet,
  wakeAllArkWallets
} from '@/api/ark'
import { ARK_SWAP_RUNNER_QUERY_KEY } from '@/constants/ark'
import {
  forgetAllArkNotificationSubscriptions,
  forgetArkNotificationSubscription,
  hasArkNotificationSubscription,
  isArkNotificationSubscriptionPending,
  listArkNotificationSubscriptionIds,
  setArkNotificationSubscription,
  setArkNotificationSubscriptionPending
} from '@/services/arkNotificationSubscriptions'
import { ensureArkWalletOpen } from '@/services/arkWallet'
import { useArkStore } from '@/store/ark'
import { useArkReceiveOverlayStore } from '@/store/arkReceiveOverlay'
import { useArkSwapsStore } from '@/store/arkSwaps'
import { useAuthStore } from '@/store/auth'
import { useBlockchainStore } from '@/store/blockchain'
import { isServiceAllowed, useServiceAccessStore } from '@/store/serviceAccess'
import type { ArkAccount, ArkMovementEvent } from '@/types/models/Ark'
import { isAppLocked } from '@/utils/appLifecycle'
import { shouldAnnounceArkReceive } from '@/utils/arkMovement'
import { isArkSwapForwardedPayment } from '@/utils/arkSwap'
import { invalidateArkAccountQueries } from '@/utils/arkSync'
import { devLog } from '@/utils/devConsole'
import { hasUnsettledArkFunds } from '@/utils/manualService'

const RECEIVE_EVENT_DEDUP_TTL_MS = 60_000
const recentReceiveEvents = new Map<string, number>()
const INVALIDATE_DEBOUNCE_MS = 400
const pendingInvalidations = new Map<string, ReturnType<typeof setTimeout>>()

// Rounds/refreshes emit bursts of movement events; coalesce them so each
// burst costs one refetch batch instead of one per event.
function scheduleAccountInvalidation(
  queryClient: QueryClient,
  accountId: string
) {
  const existing = pendingInvalidations.get(accountId)
  if (existing) {
    clearTimeout(existing)
  }
  const timer = setTimeout(() => {
    pendingInvalidations.delete(accountId)
    devLog('ark', `refetch ${accountId}`)
    void invalidateArkAccountQueries(queryClient, accountId)
  }, INVALIDATE_DEBOUNCE_MS)
  pendingInvalidations.set(accountId, timer)
}

function shouldSkipDuplicateReceiveEvent(key: string): boolean {
  const now = Date.now()
  for (const [existingKey, timestamp] of recentReceiveEvents) {
    if (now - timestamp > RECEIVE_EVENT_DEDUP_TTL_MS) {
      recentReceiveEvents.delete(existingKey)
    }
  }
  const last = recentReceiveEvents.get(key)
  if (last !== undefined && now - last < RECEIVE_EVENT_DEDUP_TTL_MS) {
    return true
  }
  recentReceiveEvents.set(key, now)
  return false
}

function notifyReceive(account: ArkAccount, event: ArkMovementEvent) {
  if (!shouldAnnounceArkReceive(event)) {
    return
  }
  const key = `${account.id}:${event.movementId}`
  if (shouldSkipDuplicateReceiveEvent(key)) {
    return
  }
  devLog('ark', `receive overlay ${event.effectiveBalanceSats} sats`)
  useArkReceiveOverlayStore.getState().enqueueReceive({
    accountId: account.id,
    accountName: account.name,
    amountSats: event.effectiveBalanceSats,
    movementId: event.movementId
  })
}

// A swap's lightning payment is forwarded on-chain, so it advances the swap
// instead of announcing a receive the user does not keep in Ark.
function handleMovementEvent(
  account: ArkAccount,
  event: ArkMovementEvent,
  queryClient: QueryClient
) {
  if (isArkSwapForwardedPayment(useArkSwapsStore.getState().jobs, event)) {
    void queryClient.invalidateQueries(
      { queryKey: ARK_SWAP_RUNNER_QUERY_KEY },
      { cancelRefetch: false }
    )
    return
  }
  notifyReceive(account, event)
}

async function subscribeAccount(
  account: ArkAccount,
  queryClient: QueryClient
): Promise<void> {
  if (
    hasArkNotificationSubscription(account.id) ||
    isArkNotificationSubscriptionPending(account.id)
  ) {
    return
  }
  setArkNotificationSubscriptionPending(account.id, true)
  try {
    await ensureArkWalletOpen(account.id)

    const accountStillExists = useArkStore
      .getState()
      .accounts.some((a) => a.id === account.id)
    if (!accountStillExists || hasArkNotificationSubscription(account.id)) {
      return
    }

    const unsubscribe = subscribeArkNotifications(
      account.serverId,
      account.id,
      (event) => {
        devLog('ark', `event ${event.type} ${account.name}`)
        scheduleAccountInvalidation(queryClient, account.id)
        handleMovementEvent(account, event, queryClient)
      }
    )
    setArkNotificationSubscription(account.id, unsubscribe)
  } finally {
    setArkNotificationSubscriptionPending(account.id, false)
  }
}

async function subscribeAccountSafe(
  account: ArkAccount,
  queryClient: QueryClient
): Promise<void> {
  try {
    await subscribeAccount(account, queryClient)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    devLog('ark', `open ${account.name} failed: ${reason}`, 'error')
  }
}

/** Accounts whose wallet may open without the user asking for it. */
function selectReachableAccounts(accounts: ArkAccount[]) {
  const { balances, onchainBalances } = useArkStore.getState()
  return accounts.filter(
    ({ id, network }) =>
      isServiceAllowed('ark', network) ||
      hasUnsettledArkFunds(balances[id], onchainBalances[id])
  )
}

function syncSubscriptions(accounts: ArkAccount[], queryClient: QueryClient) {
  const reachableAccounts = selectReachableAccounts(accounts)
  const desiredIds = new Set(reachableAccounts.map((a) => a.id))
  for (const id of listArkNotificationSubscriptionIds()) {
    if (!desiredIds.has(id)) {
      forgetArkNotificationSubscription(id)
    }
  }
  for (const account of reachableAccounts) {
    void subscribeAccountSafe(account, queryClient)
  }
}

async function resyncAccount(
  account: ArkAccount,
  queryClient: QueryClient
): Promise<void> {
  try {
    await syncArkWallet(account.serverId, account.id)
  } catch {
    // best effort — wallet may not be open yet on resume
  }
  await invalidateArkAccountQueries(queryClient, account.id)
}

// On a return past the lock timeout, the root layout's listener (registered
// before this one) has already locked the app, and the session teardown is
// about to release every wallet.
function handleAppForeground(
  queryClient: QueryClient,
  fromBackground: boolean
) {
  if (isAppLocked(useAuthStore.getState())) {
    return
  }
  const { accounts } = useArkStore.getState()
  devLog('ark', 'app foreground: resubscribe and resync')
  // Waking restarts each daemon and can cut short the work it is doing. Only a
  // stay in the background can have left it on a dead connection; a system
  // prompt over the app (inactive, as during Face ID) cannot.
  if (fromBackground) {
    void wakeAllArkWallets()
  }
  forgetAllArkNotificationSubscriptions()
  syncSubscriptions(accounts, queryClient)
  for (const account of selectReachableAccounts(accounts)) {
    void resyncAccount(account, queryClient)
  }
}

export function useArkNotifications() {
  const queryClient = useQueryClient()
  const accounts = useArkStore((state) => state.accounts)
  const isArkConnected = useServiceAccessStore(
    (state) => state.connected.ark === true
  )
  const configs = useBlockchainStore((state) => state.configs)

  useEffect(() => {
    // Defer native wallet open until after the first unlocked frame.
    const id = setTimeout(() => {
      syncSubscriptions(accounts, queryClient)
    }, 0)
    return () => clearTimeout(id)
  }, [accounts, configs, isArkConnected, queryClient])

  useEffect(() => {
    let lastState = AppState.currentState
    // iOS may come back through inactive, so remember the background stay.
    let backgroundedSinceActive = AppState.currentState === 'background'
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        backgroundedSinceActive = true
      }
      if (next === 'active' && lastState?.match(/background|inactive/)) {
        handleAppForeground(queryClient, backgroundedSinceActive)
      }
      if (next === 'active') {
        backgroundedSinceActive = false
      }
      lastState = next
    })
    return () => subscription.remove()
  }, [queryClient])
}
