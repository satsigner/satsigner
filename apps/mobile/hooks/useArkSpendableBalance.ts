import { useArkBalance } from '@/hooks/useArkBalance'
import { useArkWallet } from '@/hooks/useArkWallet'

export function useArkSpendableBalance(accountId: string | null | undefined) {
  const walletQuery = useArkWallet(accountId)
  const balanceQuery = useArkBalance(accountId)

  function retry() {
    if (walletQuery.isError) {
      void walletQuery.refetch()
      return
    }
    void balanceQuery.refetch()
  }

  return {
    isError: walletQuery.isError || balanceQuery.isError,
    retry,
    spendableSats: balanceQuery.data?.spendableSats
  }
}
