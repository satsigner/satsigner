import { useQuery } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'

import { useArkWallet } from '@/hooks/useArkWallet'
import { fetchArkOnchainWalletIdentity } from '@/services/arkWallet'
import { useAccountsStore } from '@/store/accounts'
import { findArkOnchainWalletConflict } from '@/utils/arkOnchainWallet'

/**
 * Bark's on-chain wallet and a Taproot account from the same seed hold the
 * same coins. `isChecked` stays false until it is known whether there is one.
 */
export function useArkOnchainWalletConflict(
  accountId: string | null | undefined
) {
  const { data: walletReady } = useArkWallet(accountId)
  const { data: identity } = useQuery({
    enabled: Boolean(walletReady && accountId),
    queryFn: () => {
      if (!accountId) {
        throw new Error('Ark account id is required')
      }
      return fetchArkOnchainWalletIdentity(accountId)
    },
    queryKey: ['ark', 'onchain-wallet-identity', accountId],
    staleTime: Infinity
  })
  const conflict = useAccountsStore(
    useShallow((state) =>
      identity
        ? findArkOnchainWalletConflict(state.accounts, identity)
        : undefined
    )
  )

  return { conflict, isChecked: Boolean(identity) }
}
