import { useQuery } from '@tanstack/react-query'

import { ARK_WALLET_QUERY_KEY } from '@/constants/ark'
import { useArkAccess } from '@/hooks/useArkAccess'
import { ensureArkWalletOpen } from '@/services/arkWallet'

export function useArkWallet(accountId: string | null | undefined) {
  const isAllowed = useArkAccess(accountId)
  const query = useQuery({
    enabled: isAllowed && Boolean(accountId),
    gcTime: Infinity,
    queryFn: () => {
      if (!accountId) {
        throw new Error('Ark account id is required')
      }
      return ensureArkWalletOpen(accountId)
    },
    queryKey: [...ARK_WALLET_QUERY_KEY, accountId],
    staleTime: Infinity
  })
  // Every Ark query waits for this answer. It stays cached after the access
  // ends, so it must not let them run again.
  return { ...query, data: isAllowed ? query.data : undefined }
}
