import type { QueryClient } from '@tanstack/react-query'

import { syncArkWallet } from '@/api/ark'
import { ARK_LOST_ANSWER_RECHECK_DELAY_MS } from '@/constants/ark'
import { useArkStore } from '@/store/ark'
import {
  ArkOperationBusyError,
  isArkOutcomeUnknownError
} from '@/utils/arkError'

export function invalidateArkAccountQueries(
  queryClient: QueryClient,
  accountId: string
): Promise<void> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['ark', 'balance', accountId] }),
    queryClient.invalidateQueries({
      queryKey: ['ark', 'movements', accountId]
    }),
    queryClient.invalidateQueries({ queryKey: ['ark', 'vtxos', accountId] }),
    queryClient.invalidateQueries({ queryKey: ['ark', 'exits', accountId] })
  ]).then(() => undefined)
}

export async function syncArkAccountAndInvalidate(
  queryClient: QueryClient,
  accountId: string
): Promise<void> {
  const { accounts } = useArkStore.getState()
  const account = accounts.find((a) => a.id === accountId)
  if (account) {
    try {
      await syncArkWallet(account.serverId, accountId)
    } catch {
      // a failed sync must not block refetching cached data
    }
  }
  try {
    await invalidateArkAccountQueries(queryClient, accountId)
  } catch {
    // callers fire this without awaiting; a rejection must never go unhandled
  }
}

/**
 * A send that threw can still have moved sats. When its answer got lost, the
 * server may finish it later, so the account is synced once more by then.
 */
export function syncArkAccountAfterSendError(
  queryClient: QueryClient,
  accountId: string,
  error: Error
) {
  if (error instanceof ArkOperationBusyError) {
    return
  }
  void syncArkAccountAndInvalidate(queryClient, accountId)
  if (isArkOutcomeUnknownError(error)) {
    setTimeout(() => {
      void syncArkAccountAndInvalidate(queryClient, accountId)
    }, ARK_LOST_ANSWER_RECHECK_DELAY_MS)
  }
}
