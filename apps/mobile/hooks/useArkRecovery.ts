import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'

import { ARK_RECOVERY_POLL_INTERVAL_MS } from '@/constants/ark'
import { checkArkRecovery } from '@/services/arkWallet'
import { useArkStore } from '@/store/ark'
import { invalidateArkAccountQueries } from '@/utils/arkSync'

import { useArkWallet } from './useArkWallet'

/** What the user should know about the recovery of a restored Ark wallet. */
export function useArkRecovery(accountId: string) {
  const queryClient = useQueryClient()
  const { data: walletReady } = useArkWallet(accountId)
  const [notice, dismissRecoveryIssue] = useArkStore(
    useShallow((state) => [
      state.recoveryNotices[accountId],
      state.dismissRecoveryIssue
    ])
  )
  const issue = notice?.isDismissed ? undefined : notice?.issue
  const queryKey = ['ark', 'recovery', accountId]
  const { data: isPending = false } = useQuery({
    enabled: Boolean(walletReady),
    queryFn: async () => {
      const wasPending = queryClient.getQueryData<boolean>(queryKey)
      const pending = await checkArkRecovery(accountId)
      // Funds may have come back since the last check.
      if (wasPending) {
        void invalidateArkAccountQueries(queryClient, accountId)
      }
      return pending
    },
    queryKey,
    refetchInterval: ({ state }) =>
      state.data || state.status === 'error'
        ? ARK_RECOVERY_POLL_INTERVAL_MS
        : false
  })

  function dismissIssue() {
    dismissRecoveryIssue(accountId)
  }

  return { dismissIssue, isPending, issue }
}
