import { useAccountsStore } from '@/store/accounts'

export function useAccount(id: string | null | undefined) {
  return useAccountsStore((state) =>
    state.accounts.find((account) => account.id === id)
  )
}
