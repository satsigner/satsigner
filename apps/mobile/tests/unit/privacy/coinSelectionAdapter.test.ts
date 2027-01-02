import type { Account } from '@/types/models/Account'
import {
  labelTagsOf,
  toCoinSelectionInputs
} from '@/utils/privacy/adapters/coinSelectionAdapter'

const OWN_ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
const RECEIVE_TXID = '1'.repeat(64)
const LINUX_TXID = '2'.repeat(64)

describe('labelTagsOf', () => {
  it('reads the origin tags out of the label text', () => {
    expect(labelTagsOf('[KYC] bitstamp')).toContain('kyc')
    expect(labelTagsOf('no kyc coins from peer')).toContain('nokyc')
    expect(labelTagsOf('whirlpool mix')).toContain('cj')
    expect(labelTagsOf('toxic change')).toStrictEqual(['toxic', 'change'])
  })

  it('does not call a no-KYC label KYC as well', () => {
    expect(labelTagsOf('no-KYC from a kyc-free seller')).not.toContain('kyc')
  })

  it('returns no tags for an unlabeled coin', () => {
    expect(labelTagsOf('savings')).toStrictEqual([])
  })
})

function makeAccount(): Account {
  return {
    addresses: [
      {
        address: OWN_ADDRESS,
        keychain: 'external',
        label: '',
        summary: {
          balance: 0,
          satsInMempool: 0,
          transactions: 1,
          utxos: 1
        },
        transactions: [RECEIVE_TXID],
        utxos: []
      }
    ],
    createdAt: new Date('2024-01-01T00:00:00.000Z'),
    displayIndex: 0,
    excludedUtxoOutpoints: [`${LINUX_TXID}:1`],
    id: 'account-1',
    keyCount: 1,
    keys: [],
    keysRequired: 1,
    labels: {
      [`${LINUX_TXID}:0`]: {
        label: '[KYC] bitstamp',
        ref: `${LINUX_TXID}:0`,
        type: 'output'
      }
    },
    name: 'Test',
    network: 'bitcoin',
    nostr: {},
    policyType: 'singlesig',
    summary: {
      balance: 60_000,
      numberOfAddresses: 1,
      numberOfTransactions: 1,
      numberOfUtxos: 2,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [],
    utxos: [
      {
        addressTo: OWN_ADDRESS,
        keychain: 'external',
        txid: LINUX_TXID,
        value: 60_000,
        vout: 0
      },
      {
        addressTo: OWN_ADDRESS,
        keychain: 'external',
        txid: LINUX_TXID,
        value: 10_000,
        vout: 1
      }
    ]
  } as Account
}

describe('toCoinSelectionInputs', () => {
  it('carries the label tags of the coin outpoint', () => {
    const coins = toCoinSelectionInputs(makeAccount())
    const labeled = coins.find((coin) => coin.utxo.vout === 0)

    expect(labeled?.label).toBe('[KYC] bitstamp')
    expect(labeled?.labelTags).toContain('kyc')
  })

  it('marks the excluded UTXOs as frozen', () => {
    const coins = toCoinSelectionInputs(makeAccount())
    const frozen = coins.find((coin) => coin.utxo.vout === 1)
    const spendable = coins.find((coin) => coin.utxo.vout === 0)

    expect(frozen?.frozen).toBe(true)
    expect(spendable?.frozen).toBe(false)
  })
})
