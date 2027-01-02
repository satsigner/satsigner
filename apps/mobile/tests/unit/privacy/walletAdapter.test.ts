import type { Account } from '@/types/models/Account'
import { toWalletAddressInfos } from '@/utils/privacy/adapters/walletAdapter'
import { auditAccount } from '@/utils/privacy/walletAudit'

const OWN_ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
const CHANGE_ADDRESS = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'
const OUTSIDE_ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'

const RECEIVE_TXID = '1'.repeat(64)
const SPEND_TXID = '2'.repeat(64)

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
          transactions: 2,
          utxos: 0
        },
        transactions: [RECEIVE_TXID, SPEND_TXID],
        utxos: []
      },
      {
        address: CHANGE_ADDRESS,
        keychain: 'internal',
        label: '',
        summary: {
          balance: 48_000,
          satsInMempool: 0,
          transactions: 1,
          utxos: 1
        },
        transactions: [SPEND_TXID],
        utxos: []
      }
    ],
    createdAt: new Date('2024-01-01T00:00:00.000Z'),
    displayIndex: 0,
    id: 'account-1',
    keyCount: 1,
    keys: [],
    keysRequired: 1,
    labels: {},
    name: 'Test',
    network: 'bitcoin',
    nostr: {},
    policyType: 'singlesig',
    summary: {
      balance: 48_000,
      numberOfAddresses: 2,
      numberOfTransactions: 2,
      numberOfUtxos: 1,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [
      {
        blockHeight: 800_000,
        fee: 1000,
        id: RECEIVE_TXID,
        lockTimeEnabled: false,
        prices: {},
        received: 50_000,
        sent: 0,
        timestamp: new Date('2024-01-01T00:00:00.000Z'),
        type: 'receive',
        vin: [
          {
            label: '',
            previousOutput: { txid: '9'.repeat(64), vout: 0 },
            scriptSig: '',
            sequence: 0xff_ff_ff_fd,
            value: 51_000,
            witness: []
          }
        ],
        vout: [{ address: OWN_ADDRESS, label: '', script: '', value: 50_000 }]
      },
      {
        blockHeight: 800_001,
        fee: 1000,
        id: SPEND_TXID,
        lockTimeEnabled: false,
        prices: {},
        received: 0,
        sent: 50_000,
        timestamp: new Date('2024-01-02T00:00:00.000Z'),
        type: 'send',
        vin: [
          {
            label: '',
            previousOutput: { txid: RECEIVE_TXID, vout: 0 },
            scriptSig: '',
            sequence: 0xff_ff_ff_fd,
            witness: []
          }
        ],
        vout: [
          { address: OUTSIDE_ADDRESS, label: '', script: '', value: 1000 },
          { address: CHANGE_ADDRESS, label: '', script: '', value: 48_000 }
        ]
      }
    ],
    utxos: [
      {
        addressTo: CHANGE_ADDRESS,
        keychain: 'internal',
        txid: SPEND_TXID,
        value: 48_000,
        vout: 1
      }
    ]
  } as Account
}

describe('toWalletAddressInfos', () => {
  it('lists every account address with its own transactions', () => {
    const infos = toWalletAddressInfos(makeAccount())

    expect(infos.map((info) => info.address)).toStrictEqual([
      OWN_ADDRESS,
      CHANGE_ADDRESS
    ])
    expect(infos[0].txs.map((tx) => tx.txid)).toStrictEqual([
      RECEIVE_TXID,
      SPEND_TXID
    ])
    expect(infos[1].txs.map((tx) => tx.txid)).toStrictEqual([SPEND_TXID])
    expect(infos[1].isChange).toBe(true)
  })

  it('attaches the unspent outputs of the address', () => {
    const infos = toWalletAddressInfos(makeAccount())

    expect(infos[0].utxos).toHaveLength(0)
    expect(infos[1].utxos).toHaveLength(1)
    expect(infos[1].utxos[0].value).toBe(48_000)
  })

  it('counts the transactions that funded each address', () => {
    const infos = toWalletAddressInfos(makeAccount())

    expect(infos[0].addressData?.chain_stats.funded_txo_count).toBe(1)
    expect(infos[0].addressData?.chain_stats.tx_count).toBe(2)
    expect(infos[1].addressData?.chain_stats.tx_count).toBe(1)
  })
})

describe('auditAccount', () => {
  it('scores the wallet and reports its totals', () => {
    const audit = auditAccount(makeAccount())

    expect(audit.score).toBeGreaterThanOrEqual(0)
    expect(audit.score).toBeLessThanOrEqual(100)
    expect(audit.totalTxs).toBe(2)
    expect(audit.totalUtxos).toBe(1)
    expect(audit.totalBalance).toBe(48_000)
    expect(audit.activeAddresses).toBe(2)
  })

  it('reports the origins and clusters of the wallet coins', () => {
    const audit = auditAccount(makeAccount())
    const origins = Object.values(audit.utxoOrigins)
    const totalCount = origins.reduce((sum, entry) => sum + entry.count, 0)

    expect(totalCount).toBe(1)
    expect(typeof audit.clusters.of(SPEND_TXID, 1)).toBe('string')
  })
})
