import { useAccountsStore } from '@/store/accounts'

const ERROR_ACCOUNT_NOT_FOUND = 'Account not found'

/**
 * Account of a send screen. The signAndSend layout can still render its
 * children for a moment after the account is gone, so this throws instead of
 * returning undefined.
 */
export function useSignAndSendAccount(id: string | undefined) {
  const account = useAccountsStore((state) =>
    state.accounts.find((entry) => entry.id === id)
  )
  if (!account) {
    throw new Error(ERROR_ACCOUNT_NOT_FOUND)
  }
  return account
}
