import type { Account } from '@/types/models/Account'
import {
  applyAddrLabelToAccount,
  applyImportLabelsToAccount,
  applyTxLabelToAccount,
  applyUtxoLabelToAccount
} from '@/utils/accountLabelMemory'

function makeAccount(): Account {
  return {
    addresses: [
      {
        address: 'tb1qaddr1',
        index: 0,
        keychain: 'external',
        label: '',
        network: 'signet',
        scriptVersion: 'P2WPKH',
        summary: { balance: 1000, satsInMempool: 0, transactions: 1, utxos: 1 },
        transactions: ['tx1'],
        utxos: ['tx1:0']
      }
    ],
    createdAt: new Date('2025-01-01'),
    displayIndex: 0,
    id: 'acc-1',
    keyCount: 1,
    keys: [],
    keysRequired: 1,
    labels: {},
    name: 'Vault',
    network: 'signet',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date('2025-01-01'),
      relays: [],
      syncStart: new Date('2025-01-01'),
      trustedMemberDevices: []
    },
    passwordProtected: true,
    policyType: 'singlesig',
    summary: {
      balance: 1000,
      numberOfAddresses: 1,
      numberOfTransactions: 1,
      numberOfUtxos: 1,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [
      {
        id: 'tx1',
        label: '',
        lockTimeEnabled: false,
        prices: {},
        received: 1000,
        sent: 0,
        type: 'receive',
        vin: [],
        vout: [{ address: 'tb1qaddr1', script: [], value: 1000 }]
      }
    ],
    utxos: [
      {
        addressTo: 'tb1qaddr1',
        keychain: 'external',
        label: '',
        txid: 'tx1',
        value: 1000,
        vout: 0
      }
    ]
  }
}

describe('accountLabelMemory', () => {
  it('cascades an address label to unlabeled UTXOs and transactions', () => {
    const updated = applyAddrLabelToAccount(makeAccount(), 'tb1qaddr1', 'Rent')

    expect(updated.labels.tb1qaddr1?.label).toBe('Rent')
    expect(updated.addresses[0]?.label).toBe('Rent')
    expect(updated.utxos[0]?.label).toBe('Rent')
    expect(updated.transactions[0]?.label).toBe('Rent')
  })

  it('lets a new address label reach UTXOs after a clear', () => {
    const cleared = applyAddrLabelToAccount(makeAccount(), 'tb1qaddr1', '')

    expect(cleared.labels['tx1:0']).toBeUndefined()
    expect(cleared.labels.tx1).toBeUndefined()

    const relabeled = applyAddrLabelToAccount(cleared, 'tb1qaddr1', 'Rent')

    expect(relabeled.utxos[0]?.label).toBe('Rent')
    expect(relabeled.transactions[0]?.label).toBe('Rent')
  })

  it('cascades a tx label to unlabeled UTXOs and output addresses', () => {
    const updated = applyTxLabelToAccount(makeAccount(), 'tx1', 'Payroll')

    expect(updated.labels.tx1?.label).toBe('Payroll')
    expect(updated.transactions[0]?.label).toBe('Payroll')
    expect(updated.utxos[0]?.label).toBe('Payroll')
    expect(updated.addresses[0]?.label).toBe('Payroll')
  })

  it('formats internal change UTXOs and addresses and upgrades bare [change]', () => {
    const base = makeAccount()
    const internalAccount = {
      ...base,
      addresses: [{ ...base.addresses[0], keychain: 'internal' as const }],
      labels: {
        tb1qaddr1: {
          label: '[change]',
          ref: 'tb1qaddr1',
          type: 'addr' as const
        },
        'tx1:0': {
          label: '[change]',
          ref: 'tx1:0',
          type: 'output' as const
        }
      },
      utxos: [
        { ...base.utxos[0], keychain: 'internal' as const, label: '[change]' }
      ]
    }

    const updated = applyTxLabelToAccount(internalAccount, 'tx1', 'Rent')

    expect(updated.transactions[0]?.label).toBe('Rent')
    expect(updated.utxos[0]?.label).toBe('[change] Rent')
    expect(updated.addresses[0]?.label).toBe('[change] Rent')
  })

  it('preserves [decoy] role and existing tags when upgrading bare change labels', () => {
    const base = makeAccount()
    const internalAccount = {
      ...base,
      addresses: [
        {
          ...base.addresses[0],
          address: 'tb1qchg',
          keychain: 'internal' as const
        },
        {
          ...base.addresses[0],
          address: 'tb1qdecoy',
          keychain: 'internal' as const
        }
      ],
      labels: {
        tb1qchg: {
          label: '[change] #kyc',
          ref: 'tb1qchg',
          type: 'addr' as const
        },
        tb1qdecoy: {
          label: '[decoy] #cold',
          ref: 'tb1qdecoy',
          type: 'addr' as const
        },
        'tx1:0': {
          label: '[change] #kyc',
          ref: 'tx1:0',
          type: 'output' as const
        },
        'tx1:1': {
          label: '[decoy] #cold',
          ref: 'tx1:1',
          type: 'output' as const
        }
      },
      transactions: [
        {
          ...base.transactions[0],
          vout: [
            { address: 'tb1qchg', script: [], value: 500 },
            { address: 'tb1qdecoy', script: [], value: 500 }
          ]
        }
      ],
      utxos: [
        {
          ...base.utxos[0],
          addressTo: 'tb1qchg',
          keychain: 'internal' as const,
          label: '[change] #kyc',
          vout: 0
        },
        {
          ...base.utxos[0],
          addressTo: 'tb1qdecoy',
          keychain: 'internal' as const,
          label: '[decoy] #cold',
          vout: 1
        }
      ]
    }

    const updated = applyTxLabelToAccount(internalAccount, 'tx1', 'Rent #vault')

    expect(updated.utxos[0]?.label).toBe('[change] Rent #vault #kyc')
    expect(updated.utxos[1]?.label).toBe('[decoy] Rent #vault #cold')
    expect(updated.addresses[0]?.label).toBe('[change] Rent #vault #kyc')
    expect(updated.addresses[1]?.label).toBe('[decoy] Rent #vault #cold')
    expect(updated.labels['tx1:0']?.label).toBe('[change] Rent #vault #kyc')
    expect(updated.labels['tx1:1']?.label).toBe('[decoy] Rent #vault #cold')
  })

  it('cascades a utxo label to unlabeled tx and address', () => {
    const updated = applyUtxoLabelToAccount(makeAccount(), 'tx1', 0, 'Savings')

    expect(updated.labels['tx1:0']?.label).toBe('Savings')
    expect(updated.utxos[0]?.label).toBe('Savings')
    expect(updated.transactions[0]?.label).toBe('Savings')
    expect(updated.addresses[0]?.label).toBe('Savings')
  })

  it('imports BIP-329 labels and counts matched entries', () => {
    const { account, labelsAdded } = applyImportLabelsToAccount(makeAccount(), [
      { label: 'Imported Tx', ref: 'tx1', type: 'tx' },
      { label: 'Imported Output', ref: 'tx1:0', type: 'output' }
    ])

    expect(labelsAdded).toBe(2)
    expect(account.transactions[0]?.label).toBe('Imported Tx')
    expect(account.utxos[0]?.label).toBe('Imported Output')
  })
})
