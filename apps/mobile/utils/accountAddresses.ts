import type { Account } from '@/types/models/Account'
import { parseAccountAddressesDetails } from '@/utils/parse'

function getReceiveAddressCount({ addresses }: Pick<Account, 'addresses'>) {
  return addresses.filter(({ keychain }) => keychain === 'external').length
}

/**
 * Lists addresses read from the wallet in the account. The wallet knows
 * neither their labels nor their history, so both come from the account.
 * Addresses the account already has further out stay.
 */
function withWalletAddresses(
  account: Account,
  walletAddresses: Account['addresses']
): Account {
  const read = new Set(walletAddresses.map(({ address }) => address))
  const furtherOut = account.addresses.filter(
    ({ address }) => !read.has(address)
  )
  const addresses = [...walletAddresses, ...furtherOut].map((entry) => ({
    ...entry,
    label: account.labels[entry.address]?.label ?? ''
  }))

  return {
    ...account,
    addresses: parseAccountAddressesDetails({ ...account, addresses })
  }
}

export { getReceiveAddressCount, withWalletAddresses }
