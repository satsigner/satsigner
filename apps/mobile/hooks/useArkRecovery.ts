import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'

import { isArkRecoveryPending } from '@/api/ark'
import { ARK_RECOVERY_POLL_INTERVAL_MS } from '@/constants/ark'
import { getArkAccountOrThrow, useArkStore } from '@/store/ark'
import { invalidateArkAccountQueries } from '@/utils/arkSync'

import { useArkWallet } from './useArkWallet'

/** What the user should know about the recovery of a restored Ark wallet. */
export function useArkRecovery(accountId: string) {
  const queryClient = useQueryClient()
  const { data: walletReady } = useArkWallet(accountId)
  const [issue, clearRecoveryIssue] = useArkStore(
    useShallow((state) => [
      state.recoveryIssues[accountId],
      state.clearRecoveryIssue
    ])
  )
  const queryKey = ['ark', 'recovery', accountId]
  const { data: isPending = false } = useQuery({
    enabled: Boolean(walletReady),
    queryFn: async () => {
      const wasPending = queryClient.getQueryData<boolean>(queryKey)
      const { serverId } = getArkAccountOrThrow(accountId)
      const pending = await isArkRecoveryPending(serverId, accountId)
      // Funds may have come back since the last check.
      if (wasPending) {
        void invalidateArkAccountQueries(queryClient, accountId)
      }
      return pending
    },
    queryKey,
    refetchInterval: ({ state }) =>
      state.data ? ARK_RECOVERY_POLL_INTERVAL_MS : false
  })

  function dismissIssue() {
    clearRecoveryIssue(accountId)
  }

  return { dismissIssue, isPending, issue }
}
