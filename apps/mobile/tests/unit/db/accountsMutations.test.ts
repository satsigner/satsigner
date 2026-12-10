import { getDb, runTransaction } from '@/db/connection'
import {
  insertAccount,
  insertLockedAccount,
  updateFullAccount
} from '@/db/mutations/accounts'
import { useAccountVaultSessionStore } from '@/store/accountVaultSession'
import type { Account } from '@/types/models/Account'
import { createLockedAccountStub } from '@/utils/accountVaultData'

jest.mock<typeof import('@/db/connection')>('@/db/connection', () => ({
  getDb: jest.fn(),
  runTransaction: jest.fn()
}))

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    addresses: [],
    createdAt: new Date('2025-01-01T00:00:00.000Z'),
    displayIndex: 0,
    id: 'acc-1',
    keyCount: 1,
    keys: [
      {
        creationType: 'importMnemonic',
        index: 0,
        iv: 'iv',
        scriptVersion: 'P2WPKH',
        secret: 'enc'
      }
    ],
    keysRequired: 1,
    labels: {},
    name: 'Legacy Wallet',
    network: 'bitcoin',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date('2025-01-01T00:00:00.000Z'),
      relays: [],
      syncStart: new Date('2025-01-01T00:00:00.000Z'),
      trustedMemberDevices: []
    },
    passwordProtected: false,
    policyType: 'singlesig',
    summary: {
      balance: 0,
      numberOfAddresses: 0,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'unsynced',
    transactions: [],
    utxos: [],
    ...overrides
  }
}

function parseInsertParamCounts(sql: string, params: unknown[]) {
  const columnsMatch = /INSERT INTO accounts \(([^)]+)\)/s.exec(sql)
  const valuesMatch = /VALUES \(([^)]+)\)/s.exec(sql)
  const columnCount = (columnsMatch?.[1] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean).length
  const placeholderCount = (valuesMatch?.[1] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s === '?').length
  return { columnCount, paramCount: params.length, placeholderCount }
}

describe('db/mutations/accounts INSERT binding count', () => {
  const execute = jest.fn(() => ({ rows: { _array: [] }, rowsAffected: 0 }))

  beforeEach(() => {
    jest.clearAllMocks()
    const fakeTx = { execute }
    jest.mocked(getDb).mockReturnValue(fakeTx as never)
    jest.mocked(runTransaction).mockImplementation((fn) => fn(fakeTx as never))
  })

  it('matches columns, placeholders and params in insertAccount (legacy backup restore)', () => {
    insertAccount(makeAccount())

    const firstCall = execute.mock.calls[0] as unknown as [string, unknown[]]
    const counts = parseInsertParamCounts(firstCall[0], firstCall[1])
    expect(counts.columnCount).toBeGreaterThan(0)
    expect(counts.placeholderCount).toBe(counts.columnCount)
    expect(counts.paramCount).toBe(counts.columnCount)
  })

  it('matches columns, placeholders and params in insertLockedAccount', () => {
    insertLockedAccount(
      makeAccount({ passwordProtected: true }),
      JSON.stringify({
        cipher: 'c',
        iv: 'i',
        kdf: 'k',
        salt: 's',
        tag: 't',
        v: 1
      })
    )

    const firstCall = execute.mock.calls[0] as unknown as [string, unknown[]]
    const counts = parseInsertParamCounts(firstCall[0], firstCall[1])
    expect(counts.columnCount).toBeGreaterThan(0)
    expect(counts.placeholderCount).toBe(counts.columnCount)
    expect(counts.paramCount).toBe(counts.columnCount)
  })
})

describe('updateFullAccount for a protected account', () => {
  const execute = jest.fn(() => ({ rows: { _array: [] }, rowsAffected: 0 }))

  beforeEach(() => {
    jest.clearAllMocks()
    const fakeTx = { execute }
    jest.mocked(getDb).mockReturnValue(fakeTx as never)
    jest.mocked(runTransaction).mockImplementation((fn) => fn(fakeTx as never))
    useAccountVaultSessionStore.getState().setUnlockedVault('acc-1', {
      passwordKey: { kdf: 'pbkdf2:i=1', key: 'a'.repeat(64), salt: 'b' },
      secrets: [{ mnemonic: 'abandon about' }]
    })
  })

  afterEach(() => {
    useAccountVaultSessionStore.getState().clearAllUnlockedVaults()
  })

  it('never seals the name-only stub over the account data', () => {
    const stub = createLockedAccountStub(makeAccount({ name: 'Renamed' }))

    updateFullAccount(stub)

    expect(execute).toHaveBeenCalledTimes(1)
    expect(execute).toHaveBeenCalledWith(
      'UPDATE accounts SET name = ? WHERE id = ?',
      ['Renamed', 'acc-1']
    )
  })
})
