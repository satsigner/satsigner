import type { Account } from '@/types/models/Account'
import { parseAccountAddressesDetails } from '@/utils/parse'

/**
 * Lists addresses read from the wallet in the account. The wallet knows
 * neither their labels nor their history, so both come from the account.
 */
function withWalletAddresses(
  account: Account,
  walletAddresses: Account['addresses']
): Account {
  const addresses = walletAddresses.map((entry) => ({
    ...entry,
    label: account.labels[entry.address]?.label ?? ''
  }))

  return {
    ...account,
    addresses: parseAccountAddressesDetails({ ...account, addresses })
  }
}

export { withWalletAddresses }
