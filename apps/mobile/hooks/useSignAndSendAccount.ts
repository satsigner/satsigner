import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'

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
    throw new Error(t('error.notFound.account'))
  }
  return account
}
