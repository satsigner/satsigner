import { useServiceAccess } from '@/hooks/useServiceAccess'
import { useArkStore } from '@/store/ark'
import { hasUnsettledArkFunds } from '@/utils/manualService'

/** Whether an account's wallet may open, which connects it to its server. */
export function useArkAccess(accountId: string | null | undefined) {
  const network = useArkStore(
    (state) => state.accounts.find(({ id }) => id === accountId)?.network
  )
  const hasUnsettledFunds = useArkStore(
    (state) =>
      Boolean(accountId) &&
      hasUnsettledArkFunds(
        state.balances[accountId ?? ''],
        state.onchainBalances[accountId ?? '']
      )
  )
  const isAllowed = useServiceAccess('ark', network)
  return isAllowed || hasUnsettledFunds
}
