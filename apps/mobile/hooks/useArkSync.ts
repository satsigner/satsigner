import { useMutation, useQueryClient } from '@tanstack/react-query'

import { ARK_WALLET_QUERY_KEY } from '@/constants/ark'
import { syncArkAccountAndInvalidate } from '@/utils/arkSync'

export function useArkSync(accountId: string | null | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (!accountId) {
        throw new Error('Ark account is required')
      }
      const walletQueryKey = [...ARK_WALLET_QUERY_KEY, accountId]
      if (queryClient.getQueryState(walletQueryKey)?.status === 'error') {
        await queryClient.refetchQueries({ queryKey: walletQueryKey })
      }
      await syncArkAccountAndInvalidate(queryClient, accountId)
    }
  })
}
