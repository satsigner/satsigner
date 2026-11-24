import type { Account } from '@/types/models/Account'

const PROTECTABLE_CREATION_TYPES = new Set<string>([
  'generateMnemonic',
  'importMnemonic',
  'importWif'
])

/**
 * Accounts that hold private keys on this device can take a password:
 * singlesig seed or WIF accounts, and multisig accounts with at least one
 * local seed. Watch-only accounts have nothing to protect.
 */
function canHaveAccountPassword(account: Pick<Account, 'keys' | 'policyType'>) {
  if (account.policyType === 'watchonly') {
    return false
  }
  return account.keys.some(
    (key) =>
      key.creationType !== undefined &&
      PROTECTABLE_CREATION_TYPES.has(key.creationType)
  )
}

export { canHaveAccountPassword }
