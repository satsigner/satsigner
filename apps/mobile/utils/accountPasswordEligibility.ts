import type { Account } from '@/types/models/Account'

/**
 * Any Bitcoin account with at least one key can be password-protected so its
 * descriptors, xpubs, balances, transactions, addresses and labels are hidden
 * behind the account password.
 */
function canHaveAccountPassword(account: Pick<Account, 'keys'>) {
  return account.keys.length > 0
}

export { canHaveAccountPassword }
