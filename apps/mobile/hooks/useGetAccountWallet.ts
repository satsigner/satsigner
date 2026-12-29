import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { getWalletData } from '@/api/bdk'
import { useAccountsStore } from '@/store/accounts'
import { useWalletsStore } from '@/store/wallets'
import type { Account } from '@/types/models/Account'
import { appNetworkToBdkNetwork } from '@/utils/bitcoin'
import { getAccountWithDecryptedKeys } from '@/utils/decryption'

function canLoadAccountWallet(
  account: Account | undefined
): account is Account {
  return (
    account !== undefined &&
    account.keys.length > 0 &&
    account.keys[0].creationType !== 'importAddress'
  )
}

/** Loads the wallet into the store; reports a failure once and never throws. */
async function loadAccountWallet(account: Account): Promise<boolean> {
  try {
    const decrypted = await getAccountWithDecryptedKeys(account)
    const walletData = await getWalletData(
      decrypted,
      appNetworkToBdkNetwork(account.network)
    )
    if (!walletData) {
      return false
    }
    useWalletsStore
      .getState()
      .addAccountWallet(account.id, walletData.wallet, walletData.dbPath)
    return true
  } catch (error) {
    const label = account.name ?? account.id
    const reason = error instanceof Error ? error.message : 'unknown reason'
    toast.error(`${label}: Failed to load wallet: ${reason}`)
    return false
  }
}

function accountWalletQueryKey(id: Account['id'], loaded: boolean) {
  return ['account-wallet', id, loaded ? 'loaded' : 'missing']
}

function reloadAccountWallet(queryClient: QueryClient, id: Account['id']) {
  return queryClient.refetchQueries({
    queryKey: accountWalletQueryKey(id, false)
  })
}

// Every screen of an account shares one load: several wallets opened on the
// same database would race each other. The key follows whether the wallet is
// loaded, so a wallet removed later (rescan) is loaded again. A failed load
// stays stale, so the next screen to open or the app coming back retries it.
function useAccountWalletLoad(id: Account['id']) {
  const queryClient = useQueryClient()
  const [wallet] = useWalletsStore(useShallow((state) => [state.wallets[id]]))

  const account = useAccountsStore((state) =>
    state.accounts.find((a) => a.id === id)
  )

  const canLoad = canLoadAccountWallet(account)
  const { data: loaded, isFetching } = useQuery({
    enabled: !wallet && canLoad,
    gcTime: 0,
    queryFn: () => (account ? loadAccountWallet(account) : false),
    queryKey: accountWalletQueryKey(id, Boolean(wallet)),
    retry: false
  })

  const hasLoadFailed = loaded === false && !isFetching

  return {
    hasFailed: !wallet && (!canLoad || hasLoadFailed),
    reload: () => reloadAccountWallet(queryClient, id),
    wallet
  }
}

function useGetAccountWallet(id: Account['id']) {
  return useAccountWalletLoad(id).wallet
}

/** Retries a failed wallet load, e.g. on pull-to-refresh. */
function useAccountWalletReload(id: Account['id']) {
  const queryClient = useQueryClient()
  return () => reloadAccountWallet(queryClient, id)
}

export { useAccountWalletLoad, useAccountWalletReload }

export default useGetAccountWallet
