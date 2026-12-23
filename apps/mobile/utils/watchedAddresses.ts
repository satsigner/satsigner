import { deleteKeySecret } from '@/storage/encrypted'
import { useAccountsStore } from '@/store/accounts'
import {
  getUnlockedVault,
  useAccountVaultSessionStore
} from '@/store/accountVaultSession'
import { useWalletsStore } from '@/store/wallets'
import type { Account, Key } from '@/types/models/Account'
import type { WatchedAddress } from '@/types/models/Address'
import { storeAccountSecrets } from '@/utils/accountPassword'
import { getScriptVersionType, hasSameAddresses } from '@/utils/address'
import { decryptAccountKeySecrets } from '@/utils/decryption'

function createWatchedAddress(address: string): WatchedAddress {
  return {
    address,
    label: '',
    scriptVersion: getScriptVersionType(address) || undefined,
    summary: { balance: 0, satsInMempool: 0, transactions: 0, utxos: 0 },
    transactions: [],
    utxos: []
  }
}

function toAddressDescriptor({ address }: WatchedAddress) {
  return `addr(${address})`
}

/** False as well when a stored address is missing, so that saving repairs it. */
async function hasStoredAddresses(
  account: Account,
  addresses: WatchedAddress[]
) {
  if (!hasSameAddresses(account.addresses, addresses)) {
    return false
  }
  try {
    const secrets = await decryptAccountKeySecrets(account)
    return (
      secrets.length === addresses.length &&
      addresses.every(
        (entry, index) =>
          secrets[index].externalDescriptor === toAddressDescriptor(entry)
      )
    )
  } catch {
    return false
  }
}

function withWatchedAddresses(
  account: Account,
  addresses: WatchedAddress[]
): Account {
  const [firstKey] = account.keys
  const keys = addresses.map((_, index): Key => {
    const key = { ...firstKey, index, iv: '', secret: '' }
    return key
  })

  return {
    ...account,
    addresses,
    keyCount: keys.length,
    keys,
    summary: {
      balance: 0,
      numberOfAddresses: addresses.length,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'unsynced',
    transactions: [],
    utxos: []
  }
}

/**
 * Makes the account watch exactly these addresses, in this order. The sync
 * reads the addresses from the key secrets, so those are stored first and
 * the slots no longer used are freed last.
 */
async function saveWatchedAddresses(
  account: Account,
  addresses: WatchedAddress[]
): Promise<void> {
  if (await hasStoredAddresses(account, addresses)) {
    return
  }

  const secrets = addresses.map((entry) => ({
    externalDescriptor: toAddressDescriptor(entry)
  }))
  const passwordKey = getUnlockedVault(account.id)?.passwordKey
  if (account.passwordProtected && !passwordKey) {
    throw new Error('Account is locked')
  }

  await storeAccountSecrets(account, secrets, passwordKey)

  // The app may have locked meanwhile, which must not reopen the vault.
  const vault = getUnlockedVault(account.id)
  if (vault) {
    useAccountVaultSessionStore
      .getState()
      .setUnlockedVault(account.id, { ...vault, secrets })
  }

  useAccountsStore
    .getState()
    .updateAccount(withWatchedAddresses(account, addresses))
  useWalletsStore.getState().addAccountAddress(account.id, addresses[0].address)

  for (let slot = addresses.length; slot < account.keys.length; slot += 1) {
    await deleteKeySecret(account.id, slot)
  }
}

export { createWatchedAddress, saveWatchedAddresses }
