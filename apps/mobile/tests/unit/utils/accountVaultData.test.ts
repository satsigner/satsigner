jest.mock<typeof import('react-native-quick-crypto')>(
  'react-native-quick-crypto',
  () => {
    const nodeCrypto = jest.requireActual('node:crypto')
    const shared = jest.requireActual(
      '../../../__mocks__/react-native-quick-crypto'
    ).default
    return {
      Buffer: jest.requireActual('node:buffer').Buffer,
      __esModule: true,
      default: {
        ...shared,
        createCipheriv: (alg: string, key: Uint8Array, iv: Uint8Array) =>
          nodeCrypto.createCipheriv(alg, key, iv),
        createDecipheriv: (alg: string, key: Uint8Array, iv: Uint8Array) =>
          nodeCrypto.createDecipheriv(alg, key, iv)
      }
    }
  }
)

import type { Account } from '@/types/models/Account'
import {
  createLockedAccountStub,
  hydrateUnlockedAccount,
  openAccountData,
  sealAccountData
} from '@/utils/accountVaultData'

const PASSWORD_KEY = {
  kdf: 'pbkdf2:i=1',
  key: 'a'.repeat(64),
  salt: 'b'.repeat(32)
}

const OTHER_KEY = 'c'.repeat(64)

const sampleAccount: Account = {
  addresses: [
    {
      address: 'tb1qsecretaddress',
      index: 0,
      keychain: 'external',
      label: 'Salary',
      network: 'signet',
      scriptVersion: 'P2WPKH',
      summary: { balance: 50_000, satsInMempool: 0, transactions: 1, utxos: 1 },
      transactions: ['tx-1'],
      utxos: ['tx-1:0']
    }
  ],
  birthdayDate: new Date('2025-01-15T00:00:00.000Z'),
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
  displayIndex: 2,
  excludedUtxoOutpoints: ['tx-1:0'],
  id: 'acc-vault',
  keyCount: 1,
  keys: [
    {
      creationType: 'importMnemonic',
      derivationPath: "m/84'/1'/0'",
      fingerprint: 'deadbeef',
      index: 0,
      iv: 'iv',
      name: 'Coldcard',
      scriptVersion: 'P2WPKH',
      secret: ''
    }
  ],
  keysRequired: 1,
  labels: {
    'tx-1': { label: 'Salary', ref: 'tx-1', type: 'tx' }
  },
  lastFullCheckAt: new Date('2025-02-01T00:00:00.000Z'),
  lastSyncedAt: new Date('2025-02-02T00:00:00.000Z'),
  name: 'Vault',
  network: 'signet',
  nostr: {
    autoSync: false,
    commonNpub: 'npub1test',
    commonNsec: 'nsec1secret-must-not-be-stored',
    dms: [],
    lastUpdated: new Date('2025-02-01T00:00:00.000Z'),
    relays: ['wss://relay.example.com'],
    syncStart: new Date('2025-01-01T00:00:00.000Z'),
    trustedMemberDevices: []
  },
  passwordProtected: true,
  policyType: 'singlesig',
  rpcLastBlockHash: '0000hash',
  summary: {
    balance: 50_000,
    numberOfAddresses: 1,
    numberOfTransactions: 1,
    numberOfUtxos: 1,
    satsInMempool: 0
  },
  syncStatus: 'synced',
  transactions: [],
  utxos: [
    {
      addressTo: 'tb1qsecretaddress',
      keychain: 'external',
      label: 'Salary',
      timestamp: new Date('2025-01-20T00:00:00.000Z'),
      txid: 'tx-1',
      value: 50_000,
      vout: 0
    }
  ]
}

describe('accountVaultData', () => {
  it('creates a name-only locked stub with no balances, labels, addresses or keys', () => {
    const stub = createLockedAccountStub({
      createdAt: sampleAccount.createdAt,
      displayIndex: sampleAccount.displayIndex,
      id: sampleAccount.id,
      name: sampleAccount.name,
      network: sampleAccount.network
    })

    expect(stub.name).toBe('Vault')
    expect(stub.passwordProtected).toBe(true)
    expect(stub.keys).toStrictEqual([])
    expect(stub.keyCount).toBe(0)
    expect(stub.summary).toStrictEqual({
      balance: 0,
      numberOfAddresses: 0,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    })
    expect(stub.addresses).toStrictEqual([])
    expect(stub.transactions).toStrictEqual([])
    expect(stub.utxos).toStrictEqual([])
    expect(stub.labels).toStrictEqual({})
  })

  it('seals full account data without leaking plaintext in ciphertext', () => {
    const envelope = sealAccountData(sampleAccount, PASSWORD_KEY)

    expect(envelope.cipher).not.toContain('Salary')
    expect(envelope.cipher).not.toContain('tb1qsecretaddress')
    expect(envelope.cipher).not.toContain('deadbeef')
    expect(envelope.cipher).not.toContain('Coldcard')
    expect(envelope.cipher).not.toContain('nsec1secret')
  })

  it('opens and hydrates full account data with dates restored', () => {
    const envelope = sealAccountData(sampleAccount, PASSWORD_KEY)
    const opened = openAccountData(envelope, PASSWORD_KEY.key)
    expect(opened).not.toBeNull()

    const stub = createLockedAccountStub(sampleAccount)
    const hydrated = hydrateUnlockedAccount(stub, opened!)

    expect(hydrated.summary.balance).toBe(50_000)
    expect(hydrated.labels['tx-1']?.label).toBe('Salary')
    expect(hydrated.addresses[0]?.address).toBe('tb1qsecretaddress')
    expect(hydrated.keys[0]?.fingerprint).toBe('deadbeef')
    expect(hydrated.keys[0]?.name).toBe('Coldcard')
    expect(hydrated.birthdayDate).toStrictEqual(sampleAccount.birthdayDate)
    expect(hydrated.utxos[0]?.timestamp).toStrictEqual(
      sampleAccount.utxos[0]?.timestamp
    )
    expect(hydrated.nostr.commonNsec).toBe('')
  })

  it('does not restore a sync that a restart cut short', () => {
    const envelope = sealAccountData(
      { ...sampleAccount, syncStatus: 'syncing' },
      PASSWORD_KEY
    )
    const opened = openAccountData(envelope, PASSWORD_KEY.key)
    expect(opened).not.toBeNull()

    const hydrated = hydrateUnlockedAccount(sampleAccount, opened!)

    expect(hydrated.syncStatus).toBe('synced')
  })

  it('returns null when opening with a wrong key', () => {
    const envelope = sealAccountData(sampleAccount, PASSWORD_KEY)

    expect(openAccountData(envelope, OTHER_KEY)).toBeNull()
  })
})
