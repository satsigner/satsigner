import { INITIAL_DISPLAY_INDEX } from '@/constants/account'
import { SEND_SYNC_WARNING_AFTER_MS } from '@/constants/sync'
import type { Account, Key, Secret } from '@/types/models/Account'
import {
  createResetKey,
  dropSeedFromKeyInMemory,
  getAccountBalance,
  getAccountFingerprint,
  getAccountLabelCounts,
  getAccountSpendableUtxoCount,
  getAccountTotalBalance,
  getExcludedUtxosValue,
  getNextDisplayIndex,
  hasStoredMnemonic,
  isAutoSyncDue,
  isZeroFingerprint,
  shouldWarnBeforeSend,
  updateAccountObjectLabels
} from '@/utils/account'
import { time } from '@/utils/time'

function makeKey(overrides: Partial<Key> = {}): Key {
  return {
    creationType: 'generateMnemonic',
    index: 0,
    iv: '',
    secret: '',
    ...overrides
  }
}

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    addresses: [],
    createdAt: new Date('2024-01-01'),
    id: 'acc-1',
    keyCount: 1,
    keys: [makeKey()],
    keysRequired: 1,
    labels: {},
    name: 'Test',
    network: 'bitcoin',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date(),
      relays: [],
      syncStart: new Date(),
      trustedMemberDevices: []
    },
    policyType: 'singlesig',
    summary: {
      balance: 0,
      numberOfAddresses: 0,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [],
    utxos: [],
    ...overrides
  }
}

describe('getAccountTotalBalance', () => {
  it('includes mempool sats with confirmed balance', () => {
    expect(
      getAccountTotalBalance({
        balance: 0,
        numberOfAddresses: 1,
        numberOfTransactions: 1,
        numberOfUtxos: 1,
        satsInMempool: 21_000
      })
    ).toBe(21_000)
  })

  it('sums confirmed and unconfirmed amounts', () => {
    expect(
      getAccountTotalBalance({
        balance: 50_000,
        numberOfAddresses: 1,
        numberOfTransactions: 2,
        numberOfUtxos: 2,
        satsInMempool: 10_000
      })
    ).toBe(60_000)
  })
})

describe('excluded UTXO accounting', () => {
  const utxos = [
    {
      keychain: 'external' as const,
      label: '',
      txid: 'tx-1',
      value: 50_000,
      vout: 0
    },
    {
      keychain: 'external' as const,
      label: '',
      txid: 'tx-2',
      value: 10_000,
      vout: 1
    }
  ]

  it('subtracts excluded UTXOs from balance and spendable UTXO count', () => {
    const account = makeAccount({
      excludedUtxoOutpoints: ['tx-1:0'],
      summary: {
        balance: 50_000,
        numberOfAddresses: 2,
        numberOfTransactions: 2,
        numberOfUtxos: 2,
        satsInMempool: 10_000
      },
      utxos
    })

    expect(getExcludedUtxosValue(account)).toBe(50_000)
    expect(getAccountBalance(account)).toBe(10_000)
    expect(getAccountSpendableUtxoCount(account)).toBe(1)
  })

  it('ignores stale excluded outpoints that are no longer in utxos', () => {
    const account = makeAccount({
      excludedUtxoOutpoints: ['tx-spent:0'],
      summary: {
        balance: 60_000,
        numberOfAddresses: 2,
        numberOfTransactions: 2,
        numberOfUtxos: 2,
        satsInMempool: 0
      },
      utxos
    })

    expect(getExcludedUtxosValue(account)).toBe(0)
    expect(getAccountBalance(account)).toBe(60_000)
    expect(getAccountSpendableUtxoCount(account)).toBe(2)
  })

  it('clamps balance and UTXO count at zero', () => {
    const account = makeAccount({
      excludedUtxoOutpoints: ['tx-1:0', 'tx-2:1'],
      summary: {
        balance: 40_000,
        numberOfAddresses: 2,
        numberOfTransactions: 2,
        numberOfUtxos: 1,
        satsInMempool: 0
      },
      utxos
    })

    expect(getAccountBalance(account)).toBe(0)
    expect(getAccountSpendableUtxoCount(account)).toBe(0)
  })
})

describe('dropSeedFromKeyInMemory', () => {
  it('strips mnemonic and passphrase from secret', () => {
    const secret: Secret = {
      extendedPublicKey: 'xpub123',
      externalDescriptor: 'wpkh([abc/84h/0h/0h]xpub...)',
      fingerprint: 'abcdef12',
      internalDescriptor: 'wpkh([abc/84h/0h/0h]xpub.../1/*)',
      mnemonic:
        'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
      passphrase: 'test'
    }
    const key = makeKey({ secret })
    const result = dropSeedFromKeyInMemory(key)

    expect(result.secret).toStrictEqual({
      extendedPublicKey: 'xpub123',
      externalDescriptor: 'wpkh([abc/84h/0h/0h]xpub...)',
      fingerprint: 'abcdef12',
      internalDescriptor: 'wpkh([abc/84h/0h/0h]xpub.../1/*)'
    })
    expect((result.secret as Secret).mnemonic).toBeUndefined()
    expect((result.secret as Secret).passphrase).toBeUndefined()
  })

  it('preserves key metadata', () => {
    const key = makeKey({
      creationType: 'importMnemonic',
      derivationPath: "m/84'/0'/0'",
      fingerprint: 'fp123',
      index: 2,
      iv: 'some-iv',
      name: 'Key 3',
      secret: { fingerprint: 'fp123' }
    })
    const result = dropSeedFromKeyInMemory(key)

    expect(result.index).toBe(2)
    expect(result.name).toBe('Key 3')
    expect(result.creationType).toBe('importMnemonic')
    expect(result.fingerprint).toBe('fp123')
    expect(result.derivationPath).toBe("m/84'/0'/0'")
    expect(result.iv).toBe('some-iv')
  })

  it('throws when secret is a string (encrypted)', () => {
    const key = makeKey({ secret: 'encrypted-string' })
    expect(() => dropSeedFromKeyInMemory(key)).toThrow(
      'Expected unencrypted secret object'
    )
  })

  it('handles secret with no mnemonic (watch-only)', () => {
    const secret: Secret = {
      externalDescriptor: 'wpkh(xpub...)',
      fingerprint: 'abcd1234'
    }
    const key = makeKey({ secret })
    const result = dropSeedFromKeyInMemory(key)

    expect(result.secret).toStrictEqual({
      extendedPublicKey: undefined,
      externalDescriptor: 'wpkh(xpub...)',
      fingerprint: 'abcd1234',
      internalDescriptor: undefined
    })
  })

  it('does not mutate original key', () => {
    const secret: Secret = { fingerprint: 'fp', mnemonic: 'word word word' }
    const key = makeKey({ secret })
    dropSeedFromKeyInMemory(key)

    expect((key.secret as Secret).mnemonic).toBe('word word word')
  })
})

describe('createResetKey', () => {
  it('clears the key source and secret for the slot', () => {
    expect(createResetKey(2)).toStrictEqual({
      creationType: undefined,
      fingerprint: undefined,
      index: 2,
      iv: '',
      mnemonicWordCount: undefined,
      name: '',
      scriptVersion: undefined,
      secret: ''
    })
  })
})

describe('isZeroFingerprint', () => {
  it('treats a missing or all-zero fingerprint as zero', () => {
    expect(isZeroFingerprint(undefined)).toBe(true)
    expect(isZeroFingerprint('')).toBe(true)
    expect(isZeroFingerprint('00000000')).toBe(true)
  })

  it('accepts a real fingerprint', () => {
    expect(isZeroFingerprint('73c5da0a')).toBe(false)
    expect(isZeroFingerprint('0000000a')).toBe(false)
  })
})

describe('getAccountFingerprint', () => {
  it('returns fingerprint from key metadata', () => {
    const account = makeAccount({
      keys: [makeKey({ fingerprint: 'abcdef12' })]
    })
    expect(getAccountFingerprint(account)).toBe('abcdef12')
  })

  it('returns fingerprint from decrypted secret', () => {
    const account = makeAccount({
      keys: [makeKey({ secret: { fingerprint: 'from-secret' } })]
    })
    expect(getAccountFingerprint(account)).toBe('from-secret')
  })

  it('prefers decryptedKeys fingerprint from secret', () => {
    const decryptedKeys = [makeKey({ secret: { fingerprint: 'decrypted-fp' } })]
    const account = makeAccount({
      keys: [makeKey({ fingerprint: 'meta-fp' })]
    })
    expect(getAccountFingerprint(account, decryptedKeys)).toBe('decrypted-fp')
  })

  it('falls back to decryptedKey.fingerprint if secret has none', () => {
    const decryptedKeys = [makeKey({ fingerprint: 'dk-fp', secret: {} })]
    const account = makeAccount({ keys: [makeKey()] })
    expect(getAccountFingerprint(account, decryptedKeys)).toBe('dk-fp')
  })

  it('returns empty string when no keys', () => {
    const account = makeAccount({ keys: [] })
    expect(getAccountFingerprint(account)).toBe('')
  })

  it('returns empty string when no fingerprint anywhere', () => {
    const account = makeAccount({
      keys: [makeKey({ secret: {} })]
    })
    expect(getAccountFingerprint(account)).toBe('')
  })
})

describe('getNextDisplayIndex', () => {
  it('returns INITIAL_DISPLAY_INDEX when there are no accounts', () => {
    expect(getNextDisplayIndex([])).toBe(INITIAL_DISPLAY_INDEX)
  })

  it('returns one past the max displayIndex among existing accounts', () => {
    const accounts = [
      makeAccount({ displayIndex: 0, id: 'a' }),
      makeAccount({ displayIndex: 1, id: 'b' }),
      makeAccount({ displayIndex: 2, id: 'c' })
    ]
    expect(getNextDisplayIndex(accounts)).toBe(3)
  })

  it('is unaffected by array order, only the max value matters', () => {
    const accounts = [
      makeAccount({ displayIndex: 4, id: 'a' }),
      makeAccount({ displayIndex: 1, id: 'b' }),
      makeAccount({ displayIndex: 2, id: 'c' })
    ]
    expect(getNextDisplayIndex(accounts)).toBe(5)
  })

  it('does not collide after earlier accounts are deleted (regression)', () => {
    // 5 accounts created in sequence, never reordered: 0, 1, 2, 3, 4.
    let accounts = [0, 1, 2, 3, 4].map((displayIndex) =>
      makeAccount({ displayIndex, id: `acc-${displayIndex}` })
    )

    // Delete the first two (displayIndex 0 and 1) — remaining: 2, 3, 4.
    accounts = accounts.filter((a) => a.displayIndex >= 2)

    // A naive `accounts.length + 1` (3 + 1 = 4) would collide with the
    // existing account at displayIndex 4 and sort the new account before it.
    const nextIndex = getNextDisplayIndex(accounts)
    expect(nextIndex).toBe(5)
    expect(accounts.some((a) => a.displayIndex === nextIndex)).toBe(false)
  })

  it('handles a single remaining account', () => {
    const accounts = [makeAccount({ displayIndex: 7, id: 'only' })]
    expect(getNextDisplayIndex(accounts)).toBe(8)
  })
})

describe('shouldWarnBeforeSend', () => {
  const now = Date.parse('2026-11-24T12:00:00Z')

  it('warns when the account never synced', () => {
    expect(shouldWarnBeforeSend({ lastSyncedAt: undefined }, now)).toBe(true)
  })

  it('does not warn right after a sync', () => {
    const lastSyncedAt = new Date(now - time.minutes(5))
    expect(shouldWarnBeforeSend({ lastSyncedAt }, now)).toBe(false)
  })

  it('does not warn at the limit', () => {
    const lastSyncedAt = new Date(now - SEND_SYNC_WARNING_AFTER_MS)
    expect(shouldWarnBeforeSend({ lastSyncedAt }, now)).toBe(false)
  })

  it('warns past the limit', () => {
    const lastSyncedAt = new Date(now - SEND_SYNC_WARNING_AFTER_MS - 1)
    expect(shouldWarnBeforeSend({ lastSyncedAt }, now)).toBe(true)
  })

  it('warns on a date it cannot read', () => {
    expect(
      shouldWarnBeforeSend({ lastSyncedAt: new Date('invalid') }, now)
    ).toBe(true)
  })
})

describe('isAutoSyncDue', () => {
  const lastSyncedAt = new Date('2026-01-01T12:00:00Z')
  const delayMinutes = 5
  const synced: Pick<Account, 'lastSyncedAt' | 'syncStatus'> = {
    lastSyncedAt,
    syncStatus: 'synced'
  }

  it('returns true when never synced', () => {
    expect(
      isAutoSyncDue(
        { lastSyncedAt: undefined, syncStatus: 'unsynced' },
        delayMinutes
      )
    ).toBe(true)
  })

  it('returns true for a new account created moments ago', () => {
    const now = lastSyncedAt.getTime() + time.minutes(1)
    expect(
      isAutoSyncDue({ lastSyncedAt, syncStatus: 'unsynced' }, delayMinutes, now)
    ).toBe(true)
  })

  it('returns false while the delay has not passed', () => {
    const now = lastSyncedAt.getTime() + time.minutes(1)
    expect(isAutoSyncDue(synced, delayMinutes, now)).toBe(false)
  })

  it('returns true once the delay has passed', () => {
    const now = lastSyncedAt.getTime() + time.minutes(10)
    expect(isAutoSyncDue(synced, delayMinutes, now)).toBe(true)
  })

  it('returns true when the delay is zero', () => {
    expect(isAutoSyncDue(synced, 0, lastSyncedAt.getTime())).toBe(true)
  })
})

function makeSentTx(id: string, address: string) {
  return {
    id,
    label: '',
    lockTimeEnabled: false,
    prices: {},
    received: 0,
    sent: 50_000,
    type: 'send' as const,
    vin: [],
    vout: [{ address, script: '', value: 39_000 }]
  }
}

describe('updateAccountObjectLabels', () => {
  it('propagates label to utxo by outpoint ref', () => {
    const account = makeAccount({
      labels: {
        'tx-1:0': { label: 'my-utxo', ref: 'tx-1:0', type: 'output' }
      },
      utxos: [
        {
          keychain: 'external',
          label: '',
          txid: 'tx-1',
          value: 50_000,
          vout: 0
        }
      ]
    })
    const result = updateAccountObjectLabels(account)
    expect(result.utxos[0].label).toBe('my-utxo')
  })

  it('falls back to address label for utxo', () => {
    const account = makeAccount({
      labels: {
        bc1qaddr: { label: 'savings', ref: 'bc1qaddr', type: 'addr' }
      },
      utxos: [
        {
          addressTo: 'bc1qaddr',
          keychain: 'external',
          label: '',
          txid: 'tx-1',
          value: 50_000,
          vout: 0
        }
      ]
    })
    const result = updateAccountObjectLabels(account)
    expect(result.utxos[0].label).toBe('savings')
  })

  it('joins multiple output address labels with comma and space', () => {
    const account = makeAccount({
      labels: {
        bc1qa: { label: 'Alice', ref: 'bc1qa', type: 'addr' },
        bc1qb: { label: 'Bob', ref: 'bc1qb', type: 'addr' }
      },
      transactions: [
        {
          id: 'tx-multi',
          label: '',
          received: 20_000,
          sent: 0,
          type: 'receive',
          vin: [],
          vout: [
            { address: 'bc1qa', script: [], value: 10_000 },
            { address: 'bc1qb', script: [], value: 10_000 }
          ]
        }
      ]
    })
    const result = updateAccountObjectLabels(account)
    expect(result.transactions[0].label).toBe('Alice, Bob')
    expect(result.labels['tx-multi'].label).toBe('Alice, Bob')
  })

  it('tags self-sends and keeps the existing label', () => {
    const account = makeAccount({
      addresses: [
        {
          address: 'bc1qown',
          label: '',
          summary: { balance: 0, satsInMempool: 0, transactions: 1, utxos: 1 },
          transactions: ['tx-self'],
          utxos: []
        }
      ],
      labels: {
        'tx-self': { label: 'tidy up', ref: 'tx-self', type: 'tx' }
      },
      transactions: [
        {
          id: 'tx-self',
          label: '',
          lockTimeEnabled: false,
          prices: {},
          received: 49_800,
          sent: 50_000,
          type: 'send',
          vin: [],
          vout: [{ address: 'bc1qown', script: '', value: 49_800 }]
        }
      ]
    })
    const result = updateAccountObjectLabels(account)
    expect(result.transactions[0].label).toBe('tidy up #selfsend')
    expect(result.labels['tx-self'].label).toBe('tidy up #selfsend')
    expect(updateAccountObjectLabels(result).transactions[0].label).toBe(
      'tidy up #selfsend'
    )
  })

  it('does not tag payments to other wallets as self-sends', () => {
    const account = makeAccount({
      transactions: [
        {
          id: 'tx-pay',
          label: '',
          lockTimeEnabled: false,
          prices: {},
          received: 0,
          sent: 50_000,
          type: 'send',
          vin: [],
          vout: [{ address: 'bc1qstranger', script: '', value: 49_800 }]
        }
      ]
    })
    const result = updateAccountObjectLabels(account)
    expect(result.transactions[0].label).toBe('')
  })

  it('propagates label to transaction by txid', () => {
    const account = makeAccount({
      labels: {
        'tx-1': { label: 'donation', ref: 'tx-1', type: 'tx' }
      },
      transactions: [
        {
          id: 'tx-1',
          label: '',
          lockTimeEnabled: false,
          prices: {},
          received: 50_000,
          sent: 0,
          type: 'receive',
          vin: [],
          vout: []
        }
      ]
    })
    const result = updateAccountObjectLabels(account)
    expect(result.transactions[0].label).toBe('donation')
  })

  it('falls back to output address labels for transaction', () => {
    const account = makeAccount({
      labels: {
        bc1qaddr: { label: 'cold-storage', ref: 'bc1qaddr', type: 'addr' }
      },
      transactions: [
        {
          id: 'tx-1',
          label: '',
          lockTimeEnabled: false,
          prices: {},
          received: 50_000,
          sent: 0,
          type: 'receive',
          vin: [],
          vout: [{ address: 'bc1qaddr', script: '', value: 50_000 }]
        }
      ]
    })
    const result = updateAccountObjectLabels(account)
    expect(result.transactions[0].label).toBe('cold-storage')
  })

  it('propagates label to address by address ref', () => {
    const account = makeAccount({
      addresses: [
        {
          address: 'bc1qaddr',
          label: '',
          summary: { balance: 0, satsInMempool: 0, transactions: 0, utxos: 0 },
          transactions: [],
          utxos: []
        }
      ],
      labels: {
        bc1qaddr: { label: 'main-addr', ref: 'bc1qaddr', type: 'addr' }
      }
    })
    const result = updateAccountObjectLabels(account)
    expect(result.addresses[0].label).toBe('main-addr')
  })

  it('does not mutate original account', () => {
    const account = makeAccount({
      labels: {
        'tx-1:0': { label: 'labeled', ref: 'tx-1:0', type: 'output' }
      },
      utxos: [
        {
          keychain: 'external',
          label: '',
          txid: 'tx-1',
          value: 50_000,
          vout: 0
        }
      ]
    })
    updateAccountObjectLabels(account)
    expect(account.utxos[0].label).toBe('')
  })

  it('handles empty account gracefully', () => {
    const account = makeAccount()
    const result = updateAccountObjectLabels(account)

    expect(result.utxos).toStrictEqual([])
    expect(result.transactions).toStrictEqual([])
    expect(result.addresses).toStrictEqual([])
  })

  it('labels vin and vout from tx label', () => {
    const account = makeAccount({
      labels: {
        'tx-1': { label: 'payment', ref: 'tx-1', type: 'tx' }
      },
      transactions: [
        {
          id: 'tx-1',
          label: '',
          lockTimeEnabled: false,
          prices: {},
          received: 0,
          sent: 50_000,
          type: 'send',
          vin: [
            {
              previousOutput: { txid: 'prev-tx', vout: 0 },
              scriptSig: '',
              sequence: 4_294_967_295,
              witness: []
            }
          ],
          vout: [{ address: 'bc1qout', script: '', value: 49_750 }]
        }
      ]
    })
    const result = updateAccountObjectLabels(account)

    expect(result.transactions[0].vin[0].label).toBe('payment (input 0)')
    expect(result.transactions[0].vout[0].label).toBe('payment (output 0)')
  })

  it('does not turn multiple bare [change] outputs into "[change], [change], [change]"', () => {
    const account = makeAccount({
      addresses: [
        {
          address: 'bc1qchg1',
          keychain: 'internal',
          label: '',
          summary: { balance: 0, satsInMempool: 0, transactions: 1, utxos: 1 },
          transactions: ['tx-sw'],
          utxos: []
        },
        {
          address: 'bc1qchg2',
          keychain: 'internal',
          label: '',
          summary: { balance: 0, satsInMempool: 0, transactions: 1, utxos: 1 },
          transactions: ['tx-sw'],
          utxos: []
        },
        {
          address: 'bc1qchg3',
          keychain: 'internal',
          label: '',
          summary: { balance: 0, satsInMempool: 0, transactions: 1, utxos: 1 },
          transactions: ['tx-sw'],
          utxos: []
        }
      ],
      labels: {
        bc1qchg1: { label: '[change]', ref: 'bc1qchg1', type: 'addr' },
        bc1qchg2: { label: '[change]', ref: 'bc1qchg2', type: 'addr' },
        bc1qchg3: { label: '[change]', ref: 'bc1qchg3', type: 'addr' }
      },
      transactions: [
        {
          id: 'tx-sw',
          label: '',
          lockTimeEnabled: false,
          prices: {},
          received: 30_000,
          sent: 50_000,
          type: 'send',
          vin: [],
          vout: [
            { address: 'bc1qpayee', script: '', value: 19_000 },
            { address: 'bc1qchg1', script: '', value: 10_000 },
            { address: 'bc1qchg2', script: '', value: 10_000 },
            { address: 'bc1qchg3', script: '', value: 10_000 }
          ]
        }
      ]
    })
    const result = updateAccountObjectLabels(account)
    expect(result.transactions[0].label).toBe('')
    expect(result.labels['tx-sw']).toBeUndefined()
  })

  it('heals legacy repeated [change] labels and derives change label from tx label', () => {
    const account = makeAccount({
      addresses: [
        {
          address: 'bc1qchg',
          keychain: 'internal',
          label: '',
          summary: { balance: 0, satsInMempool: 0, transactions: 1, utxos: 1 },
          transactions: ['tx-1'],
          utxos: []
        }
      ],
      labels: {
        'tx-1': { label: 'Rent', ref: 'tx-1', type: 'tx' },
        'tx-1:1': {
          label: '[change], [change], [change]',
          ref: 'tx-1:1',
          type: 'output'
        },
        'tx-old': {
          label: '[change], [change], [change]',
          ref: 'tx-old',
          type: 'tx'
        }
      },
      transactions: [
        {
          id: 'tx-1',
          label: '',
          lockTimeEnabled: false,
          prices: {},
          received: 10_000,
          sent: 50_000,
          type: 'send',
          vin: [],
          vout: [
            { address: 'bc1qpayee', script: '', value: 39_000 },
            { address: 'bc1qchg', script: '', value: 10_000 }
          ]
        },
        {
          id: 'tx-old',
          label: '',
          lockTimeEnabled: false,
          prices: {},
          received: 10_000,
          sent: 50_000,
          type: 'send',
          vin: [],
          vout: [{ address: 'bc1qpayee', script: '', value: 39_000 }]
        }
      ],
      utxos: [
        {
          addressTo: 'bc1qchg',
          keychain: 'internal',
          label: '',
          txid: 'tx-1',
          value: 10_000,
          vout: 1
        }
      ]
    })
    const result = updateAccountObjectLabels(account)
    expect(result.transactions[1].label).toBe('')
    expect(result.utxos[0].label).toBe('[change] Rent')
  })

  it('preserves existing tags and [decoy] role when deriving UTXO change label from tx label', () => {
    const account = makeAccount({
      addresses: [
        {
          address: 'bc1qchg',
          keychain: 'internal',
          label: '',
          summary: { balance: 0, satsInMempool: 0, transactions: 1, utxos: 1 },
          transactions: ['tx-1'],
          utxos: []
        },
        {
          address: 'bc1qdecoy',
          keychain: 'internal',
          label: '',
          summary: { balance: 0, satsInMempool: 0, transactions: 1, utxos: 1 },
          transactions: ['tx-1'],
          utxos: []
        }
      ],
      labels: {
        'tx-1': { label: '#shopping', ref: 'tx-1', type: 'tx' },
        'tx-1:1': { label: '[change] #kyc', ref: 'tx-1:1', type: 'output' },
        'tx-1:2': { label: '[decoy] #cold', ref: 'tx-1:2', type: 'output' }
      },
      transactions: [
        {
          id: 'tx-1',
          label: '',
          lockTimeEnabled: false,
          prices: {},
          received: 20_000,
          sent: 50_000,
          type: 'send',
          vin: [],
          vout: [
            { address: 'bc1qpayee', script: '', value: 29_000 },
            { address: 'bc1qchg', script: '', value: 10_000 },
            { address: 'bc1qdecoy', script: '', value: 10_000 }
          ]
        }
      ],
      utxos: [
        {
          addressTo: 'bc1qchg',
          keychain: 'internal',
          label: '',
          txid: 'tx-1',
          value: 10_000,
          vout: 1
        },
        {
          addressTo: 'bc1qdecoy',
          keychain: 'internal',
          label: '',
          txid: 'tx-1',
          value: 10_000,
          vout: 2
        }
      ]
    })

    const result = updateAccountObjectLabels(account)
    expect(result.utxos[0].label).toBe('[change] #shopping #kyc')
    expect(result.utxos[1].label).toBe('[decoy] #shopping #cold')
    expect(result.labels['tx-1:1']?.label).toBe('[change] #shopping #kyc')
    expect(result.labels['tx-1:2']?.label).toBe('[decoy] #shopping #cold')
  })

  it('keeps the tags of a transaction label that only repeats [change]', () => {
    const account = makeAccount({
      labels: {
        bc1qpayee: { label: 'Rent', ref: 'bc1qpayee', type: 'addr' },
        'tx-1': { label: '[change], [change] #kyc', ref: 'tx-1', type: 'tx' },
        'tx-2': { label: '[change] #kyc', ref: 'tx-2', type: 'tx' }
      },
      transactions: [
        makeSentTx('tx-1', 'bc1qunlabeled'),
        makeSentTx('tx-2', 'bc1qpayee')
      ]
    })

    const result = updateAccountObjectLabels(account)
    expect(result.transactions[0].label).toBe('#kyc')
    expect(result.transactions[1].label).toBe('Rent #kyc')
    expect(result.labels['tx-2'].label).toBe('Rent #kyc')
  })

  it('preserves text after hashtags on ordinary address-fallback output labels', () => {
    const account = makeAccount({
      addresses: [
        {
          address: 'bc1qrecv',
          keychain: 'external',
          label: '',
          summary: { balance: 0, satsInMempool: 0, transactions: 1, utxos: 1 },
          transactions: ['tx-1'],
          utxos: []
        }
      ],
      labels: {
        bc1qrecv: {
          label: 'Invoice #12 from Bob',
          ref: 'bc1qrecv',
          type: 'addr'
        }
      },
      transactions: [
        {
          id: 'tx-1',
          label: '',
          lockTimeEnabled: false,
          prices: {},
          received: 10_000,
          sent: 0,
          type: 'receive',
          vin: [],
          vout: [{ address: 'bc1qrecv', script: '', value: 10_000 }]
        }
      ],
      utxos: [
        {
          addressTo: 'bc1qrecv',
          keychain: 'external',
          label: '',
          txid: 'tx-1',
          value: 10_000,
          vout: 0
        }
      ]
    })

    const result = updateAccountObjectLabels(account)
    expect(result.utxos[0].label).toBe('Invoice #12 from Bob')
    expect(result.transactions[0].label).toBe('Invoice #12 from Bob')
  })
})

describe('hasStoredMnemonic', () => {
  it('is true for a decrypted key that keeps its mnemonic', () => {
    expect(
      hasStoredMnemonic(makeKey({ secret: { mnemonic: 'abandon ability' } }))
    ).toBe(true)
  })

  it('is false without a mnemonic, for an encrypted key or no key', () => {
    expect(
      hasStoredMnemonic(makeKey({ secret: { extendedPublicKey: 'xpub' } }))
    ).toBe(false)
    expect(hasStoredMnemonic(makeKey({ secret: 'encrypted' }))).toBe(false)
    expect(hasStoredMnemonic(undefined)).toBe(false)
  })
})

describe('getAccountLabelCounts', () => {
  it('counts only labels of current utxos, addresses and transactions', () => {
    const account = makeAccount({
      addresses: [
        {
          address: 'bc1qmine',
          label: '',
          summary: {
            balance: 0,
            satsInMempool: 0,
            transactions: 0,
            utxos: 0
          },
          transactions: [],
          utxos: []
        }
      ],
      labels: {
        bc1qforeign: { label: 'shop', ref: 'bc1qforeign', type: 'addr' },
        bc1qmine: { label: 'savings', ref: 'bc1qmine', type: 'addr' },
        'spent-tx:0': { label: 'spent', ref: 'spent-tx:0', type: 'output' },
        'tx-1': { label: 'rent', ref: 'tx-1', type: 'tx' },
        'tx-1:0': { label: 'rent', ref: 'tx-1:0', type: 'output' },
        'tx-1:1': { label: 'rent', ref: 'tx-1:1', type: 'output' }
      },
      transactions: [
        {
          id: 'tx-1',
          lockTimeEnabled: false,
          prices: {},
          received: 0,
          sent: 0,
          type: 'send',
          vin: [],
          vout: []
        }
      ],
      utxos: [
        { keychain: 'internal', label: '', txid: 'tx-1', value: 1000, vout: 1 },
        { keychain: 'external', label: '', txid: 'tx-2', value: 2000, vout: 0 }
      ]
    })

    expect(getAccountLabelCounts(account)).toStrictEqual({
      addresses: { labeled: 1, total: 1 },
      transactions: { labeled: 1, total: 1 },
      utxos: { labeled: 1, total: 2 }
    })
  })
})
