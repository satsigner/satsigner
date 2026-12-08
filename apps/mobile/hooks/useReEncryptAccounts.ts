import { useAccountsStore } from '@/store/accounts'
import { reEncryptPinBoundSecrets } from '@/utils/reEncryptPinSecrets'

export default function useReEncryptAccounts() {
  function reEncryptAccounts(oldPinEncrypted: string, newPinEncrypted: string) {
    const { accounts } = useAccountsStore.getState()
    return reEncryptPinBoundSecrets(oldPinEncrypted, newPinEncrypted, accounts)
  }

  return reEncryptAccounts
}
