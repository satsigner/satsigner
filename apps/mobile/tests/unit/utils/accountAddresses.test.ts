import type { Account } from '@/types/models/Account'
import type { Address } from '@/types/models/Address'
import { withWalletAddresses } from '@/utils/accountAddresses'
import { createLockedAccountStub } from '@/utils/accountVaultData'

function walletAddress(address: string, index = 0): Address {
  return {
    address,
    index,
    keychain: 'external',
    label: '',
    network: 'signet',
    summary: { balance: 0, satsInMempool: 0, transactions: 0, utxos: 0 },
    transactions: [],
    utxos: []
  }
}

function accountWith(overrides: Partial<Account>): Account {
  return {
    ...createLockedAccountStub({
      createdAt: new Date(0),
      displayIndex: 0,
      id: 'account-1',
      name: 'Account',
      network: 'signet'
    }),
    keys: [{ index: 0, iv: '', secret: '' }],
    ...overrides
  }
}

describe('withWalletAddresses', () => {
  it('puts the stored labels on the addresses of the wallet', () => {
    const account = accountWith({
      labels: { a: { label: 'Donations', ref: 'a', type: 'addr' } }
    })

    const { addresses } = withWalletAddresses(account, [
      walletAddress('a'),
      walletAddress('b', 1)
    ])

    expect(addresses.map(({ label }) => label)).toStrictEqual(['Donations', ''])
  })
})
