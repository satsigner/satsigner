import { RESTORE_ROLLBACK_ATTEMPTS } from '@/constants/backup'
import { useSettingsStore } from '@/store/settings'
import {
  cancelAllAccountSyncs,
  settleCancelledSyncStatuses
} from '@/utils/accountSyncRuns'
import { backupKeySecretFields } from '@/utils/keyBackup'
import { performRecoverOverwrite } from '@/utils/recoverBackup'

jest.mock<typeof import('@/utils/crypto')>('@/utils/crypto', () => ({
  aesEncrypt: jest.fn(),
  randomIv: jest.fn()
}))

jest.mock<Partial<typeof import('@/utils/pin')>>('@/utils/pin', () => ({
  getPin: jest.fn()
}))

jest.mock<typeof import('@/utils/nostrSyncService')>(
  '@/utils/nostrSyncService',
  () => ({
    resetInstance: jest.fn()
  })
)

jest.mock<typeof import('@/storage/encrypted')>('@/storage/encrypted', () => ({
  deleteArkMnemonic: jest.fn().mockResolvedValue(undefined),
  deleteEcashMnemonic: jest.fn().mockResolvedValue(undefined),
  deleteKeySecret: jest.fn().mockResolvedValue(undefined),
  deleteNostrAccountSecret: jest.fn().mockResolvedValue(undefined),
  deleteNostrIdentitySecret: jest.fn().mockResolvedValue(undefined),
  getArkMnemonic: jest.fn().mockResolvedValue(null),
  getEcashMnemonic: jest.fn().mockResolvedValue(null),
  getKeySecret: jest.fn().mockResolvedValue(null),
  getNostrAccountSecret: jest.fn().mockResolvedValue(null),
  getNostrIdentitySecret: jest.fn().mockResolvedValue(null),
  storeArkMnemonic: jest.fn().mockResolvedValue(undefined),
  storeEcashMnemonic: jest.fn().mockResolvedValue(undefined),
  storeKeySecret: jest.fn().mockResolvedValue(undefined),
  storeNostrAccountSecret: jest.fn().mockResolvedValue(undefined),
  storeNostrIdentitySecret: jest.fn().mockResolvedValue(undefined)
}))

jest.mock<typeof import('@/utils/restoreRollback')>(
  '@/utils/restoreRollback',
  () => ({
    rollbackPersistedState: jest.fn().mockResolvedValue(undefined),
    snapshotPersistedState: jest.fn().mockResolvedValue({
      accounts: [],
      arkMnemonics: [],
      ecashMnemonics: [],
      keySecrets: [],
      lockedData: [],
      nostrAccountSecrets: [],
      nostrIdentitySecrets: [],
      passwordJournals: []
    })
  })
)

jest.mock<typeof import('@/utils/arkBackup')>('@/utils/arkBackup', () => ({
  deleteLeftoverArkDatadirs: jest.fn().mockResolvedValue(undefined),
  prepareArkMnemonics: (
    mnemonics: Record<string, string | null> | undefined
  ) => {
    if (!mnemonics) {
      return []
    }
    return Object.entries(mnemonics)
      .filter((entry): entry is [string, string] => Boolean(entry[1]))
      .map(([accountId, mnemonic]) => ({ accountId, mnemonic }))
  },
  releaseArkWalletsForRestore: jest.fn(),
  restoreArkLabelsFromBackup: jest.fn(),
  restoreArkStoreFromBackup: jest.fn()
}))

jest.mock<typeof import('@/store/accounts')>('@/store/accounts', () => ({
  useAccountsStore: { getState: jest.fn(), setState: jest.fn() }
}))
jest.mock<typeof import('@/store/ark')>('@/store/ark', () => ({
  useArkStore: { getState: jest.fn(), setState: jest.fn() }
}))
jest.mock<typeof import('@/store/arkExitClaims')>(
  '@/store/arkExitClaims',
  () => ({
    useArkExitClaimsStore: { getState: jest.fn(), setState: jest.fn() }
  })
)
jest.mock<typeof import('@/store/arkSwaps')>('@/store/arkSwaps', () => ({
  useArkSwapsStore: { getState: jest.fn(), setState: jest.fn() }
}))
jest.mock<typeof import('@/store/auth')>('@/store/auth', () => ({
  useAuthStore: { getState: jest.fn() }
}))
jest.mock<typeof import('@/store/blockchain')>('@/store/blockchain', () => ({
  useBlockchainStore: { getState: jest.fn(), setState: jest.fn() }
}))
jest.mock<typeof import('@/store/ecash')>('@/store/ecash', () => ({
  useEcashStore: { getState: jest.fn(), setState: jest.fn() }
}))
jest.mock<typeof import('@/store/lightning')>('@/store/lightning', () => ({
  useLightningStore: { getState: jest.fn(), setState: jest.fn() }
}))
jest.mock<typeof import('@/store/nostr')>('@/store/nostr', () => ({
  useNostrStore: { getState: jest.fn(), setState: jest.fn() }
}))
jest.mock<typeof import('@/store/nostrIdentity')>(
  '@/store/nostrIdentity',
  () => ({
    useNostrIdentityStore: { getState: jest.fn(), setState: jest.fn() }
  })
)
jest.mock<typeof import('@/store/settings')>('@/store/settings', () => ({
  useSettingsStore: { getState: jest.fn(), setState: jest.fn() }
}))
jest.mock<typeof import('@/store/transactionBuilder')>(
  '@/store/transactionBuilder',
  () => ({
    useTransactionBuilderStore: { getState: jest.fn(), setState: jest.fn() }
  })
)
jest.mock<typeof import('@/store/wallets')>('@/store/wallets', () => ({
  useWalletsStore: { getState: jest.fn(), setState: jest.fn() }
}))
jest.mock<Partial<typeof import('@/utils/accountSyncRuns')>>(
  '@/utils/accountSyncRuns',
  () => ({
    cancelAllAccountSyncs: jest.fn(),
    settleCancelledSyncStatuses: jest.fn()
  })
)

const { getPin } = jest.requireMock('@/utils/pin') as {
  getPin: jest.Mock
}

const WIF_PRIVATE_KEY_HEX =
  '0c28fca386c7a227600b2fe50b7cae11ec86d3bf1fbe471be89827e19d72aa1d'

function setPin(pin: string | null) {
  if (pin === null) {
    getPin.mockRejectedValue(new Error('PIN unavailable'))
    return
  }
  getPin.mockResolvedValue(pin)
}

describe('performRecoverOverwrite validation', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('fails when PIN is unavailable', async () => {
    setPin(null)
    const result = await performRecoverOverwrite('{}')
    expect(result).toStrictEqual({ error: 'PIN unavailable', success: false })
  })

  it('fails when payload is not valid JSON', async () => {
    setPin('1234')
    const result = (await performRecoverOverwrite('{not json')) as Extract<
      Awaited<ReturnType<typeof performRecoverOverwrite>>,
      { success: false }
    >
    expect(result.success).toBe(false)
    expect(result.error.length).toBeGreaterThan(0)
  })

  it('fails when payload is a JSON primitive (not object)', async () => {
    setPin('1234')
    const result = await performRecoverOverwrite('"a string"')
    expect(result).toStrictEqual({
      error: 'Backup payload is not an object',
      success: false
    })
  })

  it('fails when accounts array is missing', async () => {
    setPin('1234')
    const result = await performRecoverOverwrite(JSON.stringify({}))
    expect(result).toStrictEqual({
      error: 'Backup missing accounts array',
      success: false
    })
  })

  it('fails when accounts is not an array', async () => {
    setPin('1234')
    const result = await performRecoverOverwrite(
      JSON.stringify({ accounts: 'not an array' })
    )
    expect(result).toStrictEqual({
      error: 'Backup missing accounts array',
      success: false
    })
  })

  it('fails when an account is missing its keys array', async () => {
    setPin('1234')
    const result = await performRecoverOverwrite(
      JSON.stringify({ accounts: [{ id: 'x', name: 'A' }] })
    )
    expect(result).toStrictEqual({
      error: 'Backup account missing keys array',
      success: false
    })
  })

  it('fails when a key is missing both seedWords and passphrase', async function failsWhenKeyMissingSeedData() {
    setPin('1234')
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'x',
            keys: [{ index: 0, name: 'k1' }],
            name: 'A'
          }
        ]
      })
    )
    expect(result).toStrictEqual({
      error: 'Backup key missing seed data',
      success: false
    })
  })

  it('fails when serverSettings omit configsMempool', async () => {
    setPin('1234')
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [],
        serverSettings: {
          configs: {},
          customServers: [],
          selectedNetwork: 'bitcoin'
        }
      })
    )
    expect(result).toStrictEqual({
      error: 'Backup server settings are invalid',
      success: false
    })
  })

  it('fails when serverSettings configs fail schema validation', async () => {
    setPin('1234')
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [],
        serverSettings: {
          configs: {
            bitcoin: {
              config: {},
              server: { network: 'bitcoin', url: 'ssl://example:50002' }
            }
          },
          configsMempool: { bitcoin: '', signet: '', testnet: '' },
          customServers: [],
          selectedNetwork: 'bitcoin'
        }
      })
    )
    expect(result).toStrictEqual({
      error: 'Backup server settings are invalid',
      success: false
    })
  })

  it('does not invoke encryption or store mutations on validation failure', async () => {
    setPin('1234')
    const { aesEncrypt } = jest.requireMock('@/utils/crypto') as {
      aesEncrypt: jest.Mock
    }
    const { storeKeySecret } = jest.requireMock('@/storage/encrypted') as {
      storeKeySecret: jest.Mock
    }
    await performRecoverOverwrite('{not json')
    expect(aesEncrypt).not.toHaveBeenCalled()
    expect(storeKeySecret).not.toHaveBeenCalled()
  })

  it('fails when a key entry is not an object', async () => {
    setPin('1234')
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [{ id: 'x', keys: [null], name: 'A' }]
      })
    )
    expect(result).toStrictEqual({
      error: 'Backup key missing seed data',
      success: false
    })
  })

  it('fails when the lightning section carries an invalid config', async () => {
    setPin('1234')
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [],
        lightning: { config: { url: 'https://node.example' } }
      })
    )
    expect(result).toStrictEqual({
      error: 'Backup lightning config is invalid',
      success: false
    })
  })
})

function backupWithWordList(mnemonicWordList: string) {
  return JSON.stringify({
    accounts: [],
    settings: {
      currencyUnit: 'sats',
      mnemonicWordList,
      useZeroPadding: false
    },
    version: 1
  })
}

function minimalBackup(extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    accounts: [
      {
        id: 'acc-1',
        keys: [{ index: 0, name: 'k1', seedWords: 'abandon abandon' }],
        name: 'Wallet',
        network: 'bitcoin',
        policyType: 'singlesig'
      }
    ],
    settings: {
      currencyUnit: 'sats',
      mnemonicWordList: 'english',
      useZeroPadding: false
    },
    version: 1,
    ...extra
  })
}

describe('performRecoverOverwrite restore', () => {
  const addAccount = jest.fn()
  const addCustomServer = jest.fn()
  const removeCustomServer = jest.fn()
  const setSelectedNetwork = jest.fn()
  const updateServer = jest.fn()
  const updateConfig = jest.fn()
  const updateConfigMempool = jest.fn()
  const clearAllNostrState = jest.fn()
  const clearAllDataEcash = jest.fn()
  const clearAllDataArk = jest.fn()
  const clearAllDataTransactionBuilder = jest.fn()
  const deleteAccounts = jest.fn()
  const deleteWallets = jest.fn()
  const clearAllIdentities = jest.fn()
  const addIdentity = jest.fn()
  const setActiveIdentity = jest.fn()
  const setRelays = jest.fn()
  const setRestoredPublicServerName = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    setPin('1234')

    const { useAuthStore } = jest.requireMock('@/store/auth') as {
      useAuthStore: { getState: jest.Mock }
    }
    useAuthStore.getState.mockReturnValue({ setRestoredPublicServerName })

    const { aesEncrypt, randomIv } = jest.requireMock('@/utils/crypto') as {
      aesEncrypt: jest.Mock
      randomIv: jest.Mock
    }
    aesEncrypt.mockResolvedValue('encrypted-secret')
    randomIv.mockReturnValue('iv')

    const { useAccountsStore } = jest.requireMock('@/store/accounts') as {
      useAccountsStore: { getState: jest.Mock }
    }
    const { useArkStore } = jest.requireMock('@/store/ark') as {
      useArkStore: { getState: jest.Mock }
    }
    const { useBlockchainStore } = jest.requireMock('@/store/blockchain') as {
      useBlockchainStore: { getState: jest.Mock }
    }
    const { useEcashStore } = jest.requireMock('@/store/ecash') as {
      useEcashStore: { getState: jest.Mock }
    }
    const { useLightningStore } = jest.requireMock('@/store/lightning') as {
      useLightningStore: { getState: jest.Mock }
    }
    const { useNostrStore } = jest.requireMock('@/store/nostr') as {
      useNostrStore: { getState: jest.Mock }
    }
    const { useNostrIdentityStore } = jest.requireMock(
      '@/store/nostrIdentity'
    ) as {
      useNostrIdentityStore: { getState: jest.Mock }
    }
    const { useSettingsStore } = jest.requireMock('@/store/settings') as {
      useSettingsStore: { getState: jest.Mock }
    }
    const { useWalletsStore } = jest.requireMock('@/store/wallets') as {
      useWalletsStore: { getState: jest.Mock }
    }
    const { useTransactionBuilderStore } = jest.requireMock(
      '@/store/transactionBuilder'
    ) as {
      useTransactionBuilderStore: { getState: jest.Mock }
    }

    useAccountsStore.getState.mockReturnValue({
      addAccount,
      deleteAccounts
    })
    useArkStore.getState.mockReturnValue({
      accounts: [],
      addAccount: jest.fn(),
      clearAllData: clearAllDataArk
    })
    const blockchainState = {
      addCustomServer,
      configs: {
        bitcoin: {
          config: {},
          server: { backend: 'esplora', network: 'bitcoin', url: '' }
        },
        signet: {
          config: {},
          server: { backend: 'electrum', network: 'signet', url: '' }
        },
        testnet: {
          config: {},
          server: { backend: 'esplora', network: 'testnet', url: '' }
        }
      },
      configsMempool: { bitcoin: '', signet: '', testnet: '' },
      customServers: [],
      removeCustomServer,
      selectedNetwork: 'bitcoin',
      setSelectedNetwork,
      updateConfig,
      updateConfigMempool,
      updateServer
    }
    useBlockchainStore.getState.mockReturnValue(blockchainState)
    // Like the real store, an update leaves earlier snapshots untouched.
    updateServer.mockImplementation(
      (network: keyof typeof blockchainState.configs, server: unknown) => {
        const state: typeof blockchainState = useBlockchainStore.getState()
        useBlockchainStore.getState.mockReturnValue({
          ...state,
          configs: {
            ...state.configs,
            [network]: { ...state.configs[network], server }
          }
        })
      }
    )
    useEcashStore.getState.mockReturnValue({
      accounts: [],
      clearAllData: clearAllDataEcash
    })
    useLightningStore.getState.mockReturnValue({
      clearConfig: jest.fn(),
      setChannels: jest.fn(),
      setConfig: jest.fn(),
      setConnected: jest.fn(),
      setLastSync: jest.fn(),
      setNodeInfo: jest.fn()
    })
    useNostrStore.getState.mockReturnValue({
      clearAllNostrState
    })
    useNostrIdentityStore.getState.mockReturnValue({
      addIdentity,
      clearAll: clearAllIdentities,
      setActiveIdentity,
      setRelays
    })
    useSettingsStore.getState.mockReturnValue({
      setCurrencyUnit: jest.fn(),
      setMnemonicWordList: jest.fn(),
      setUseZeroPadding: jest.fn()
    })
    useWalletsStore.getState.mockReturnValue({
      deleteWallets
    })
    useTransactionBuilderStore.getState.mockReturnValue({
      clearAllData: clearAllDataTransactionBuilder
    })
  })

  it('drops the transaction draft of the replaced accounts', async () => {
    const result = await performRecoverOverwrite(minimalBackup())

    expect(result).toStrictEqual({ success: true })
    expect(clearAllDataTransactionBuilder).toHaveBeenCalledTimes(1)
  })

  it('restores labels, nostr sync credentials, and custom backends', async () => {
    const labels = {
      'txid:0': {
        label: 'coffee',
        ref: 'txid:0',
        type: 'output' as const
      }
    }
    const nostr = {
      autoSync: true,
      commonNpub: 'npub1common',
      commonNsec: 'nsec1common',
      deviceMnemonic:
        'abandon ability able about above absent absorb abstract absurd abuse access accident',
      deviceNpub: 'npub1device',
      deviceNsec: 'nsec1device',
      dms: [],
      lastUpdated: '2024-01-01T00:00:00.000Z',
      relays: ['wss://relay.example'],
      syncStart: '2024-01-01T00:00:00.000Z',
      trustedMemberDevices: []
    }
    const customServer = {
      backend: 'electrum' as const,
      name: 'My Electrum',
      network: 'bitcoin' as const,
      url: 'ssl://electrum.example:50002'
    }
    const bitcoinServer = {
      backend: 'esplora' as const,
      name: 'Default',
      network: 'bitcoin' as const,
      url: 'ssl://default.example:50002'
    }
    const bitcoinConfig = {
      connectionMode: 'auto' as const,
      connectionTestInterval: 60,
      retries: 1,
      stopGap: 20,
      timeDiffBeforeAutoSync: 5,
      timeout: 8
    }

    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'acc-1',
            keys: [{ index: 0, name: 'k1', seedWords: 'abandon abandon' }],
            labels,
            name: 'Wallet',
            network: 'bitcoin',
            nostr,
            policyType: 'singlesig'
          }
        ],
        nostrIdentities: {
          activeIdentityNpub: null,
          identities: [],
          relays: ['wss://identity-relay.example']
        },
        serverSettings: {
          configs: {
            bitcoin: { config: bitcoinConfig, server: bitcoinServer }
          },
          configsMempool: {
            bitcoin: 'https://mempool.example',
            signet: '',
            testnet: ''
          },
          customServers: [customServer],
          selectedNetwork: 'bitcoin'
        },
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    expect(setRestoredPublicServerName).toHaveBeenCalledWith('Default')
    expect(addAccount).toHaveBeenCalledTimes(1)
    const restored = addAccount.mock.calls[0][0] as {
      labels: typeof labels
      nostr: {
        commonNsec: string
        deviceMnemonic?: string
        deviceNsec?: string
        relays: string[]
      }
    }
    expect(restored.labels).toStrictEqual(labels)
    expect(restored.nostr).toStrictEqual(
      expect.objectContaining({
        commonNsec: 'nsec1common',
        deviceMnemonic:
          'abandon ability able about above absent absorb abstract absurd abuse access accident',
        deviceNsec: 'nsec1device',
        relays: ['wss://relay.example']
      })
    )
    expect(setSelectedNetwork).toHaveBeenCalledWith('bitcoin')
    expect(updateServer).toHaveBeenCalledWith(
      'bitcoin',
      expect.objectContaining({
        url: 'ssl://default.example:50002'
      })
    )
    expect(addCustomServer).toHaveBeenCalledWith(customServer)
    expect(setRelays).toHaveBeenCalledWith(['wss://identity-relay.example'])
  })

  it('restores label times, which the backup holds as strings, as dates', async () => {
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'acc-1',
            keys: [{ index: 0, name: 'k1', seedWords: 'abandon abandon' }],
            labels: {
              'txid:0': {
                label: 'coffee',
                ref: 'txid:0',
                time: '2024-01-01T00:00:00.000Z',
                type: 'output'
              },
              'txid:1': { ref: 'txid:1', type: 'output' }
            },
            name: 'Wallet',
            network: 'bitcoin',
            policyType: 'singlesig'
          }
        ],
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    expect(addAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: {
          'txid:0': {
            label: 'coffee',
            ref: 'txid:0',
            time: new Date('2024-01-01T00:00:00.000Z'),
            type: 'output'
          }
        }
      })
    )
  })

  it('keeps a label whose ref is __proto__ as its own entry', async () => {
    const label = { label: 'odd', ref: '__proto__', type: 'tx' }
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'acc-1',
            keys: [{ index: 0, name: 'k1', seedWords: 'abandon abandon' }],
            labels: Object.fromEntries([['__proto__', label]]),
            name: 'Wallet',
            network: 'bitcoin',
            policyType: 'singlesig'
          }
        ],
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    const [[restored]] = addAccount.mock.calls
    expect(Object.hasOwn(restored.labels, '__proto__')).toBe(true)
    expect(Object.getPrototypeOf(restored.labels)).toBe(Object.prototype)
  })

  it('defaults missing labels to an empty record', async () => {
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'acc-1',
            keys: [{ index: 0, name: 'k1', seedWords: 'abandon abandon' }],
            name: 'Wallet',
            network: 'bitcoin',
            policyType: 'singlesig'
          }
        ],
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    const restored = addAccount.mock.calls[0][0] as { labels: object }
    expect(restored.labels).toStrictEqual({})
  })

  it('restores the account creation date when the backup has one', async () => {
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            createdAt: '2025-06-01T00:00:00.000Z',
            id: 'acc-1',
            keys: [{ index: 0, name: 'k1', seedWords: 'abandon abandon' }],
            name: 'Wallet',
            network: 'bitcoin',
            policyType: 'singlesig'
          }
        ],
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    expect(addAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        createdAt: new Date('2025-06-01T00:00:00.000Z')
      })
    )
  })

  it('leaves a restored account never synced', async () => {
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'acc-1',
            keys: [{ index: 0, name: 'k1', seedWords: 'abandon abandon' }],
            name: 'Wallet',
            network: 'bitcoin',
            policyType: 'singlesig'
          }
        ],
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    const [[restored]] = addAccount.mock.calls
    expect(restored.lastSyncedAt).toBeUndefined()
    expect(restored.syncStatus).toBe('unsynced')
  })

  it('restores a WIF key from its private key', async () => {
    const { aesEncrypt } = jest.requireMock('@/utils/crypto') as {
      aesEncrypt: jest.Mock
    }
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'acc-wif',
            keys: [
              {
                creationType: 'importWif',
                index: 0,
                name: 'k1',
                privateKey: WIF_PRIVATE_KEY_HEX,
                privateKeyCompressed: true,
                scriptVersion: 'P2WPKH'
              }
            ],
            name: 'Paper wallet',
            network: 'bitcoin',
            policyType: 'singlesig'
          }
        ],
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    const [[stored]] = aesEncrypt.mock.calls
    expect(JSON.parse(stored)).toStrictEqual({
      externalDescriptor: expect.stringMatching(/^wpkh\(/),
      privateKey: WIF_PRIVATE_KEY_HEX,
      privateKeyCompressed: true
    })
  })

  it('restores a watch-only key from its public data', async () => {
    const { aesEncrypt } = jest.requireMock('@/utils/crypto') as {
      aesEncrypt: jest.Mock
    }
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'acc-watch',
            keys: [
              {
                creationType: 'importExtendedPub',
                extendedPublicKey: 'xpub',
                fingerprint: '73c5da0a',
                index: 0,
                name: 'k1',
                scriptVersion: 'P2WPKH'
              }
            ],
            name: 'Watch',
            network: 'bitcoin',
            policyType: 'watchonly'
          }
        ],
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    const [[stored]] = aesEncrypt.mock.calls
    expect(JSON.parse(stored)).toStrictEqual({
      extendedPublicKey: 'xpub',
      fingerprint: '73c5da0a'
    })
  })

  it('lists the addresses of a watch-only account before its first sync', async () => {
    const addresses = [
      'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx',
      'tb1qzfrh7avv5d9v2yzx75d7wlqy39mz0quxgfqddy'
    ]
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'acc-addresses',
            keys: addresses.map((address, index) => ({
              creationType: 'importAddress',
              externalDescriptor: `addr(${address})`,
              index,
              scriptVersion: 'P2WPKH'
            })),
            name: 'Watched',
            network: 'signet',
            policyType: 'watchonly'
          }
        ],
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    const [[restored]] = addAccount.mock.calls
    expect(
      restored.addresses.map((entry: { address: string }) => entry.address)
    ).toStrictEqual(addresses)
    expect(restored.summary.numberOfAddresses).toBe(2)
  })

  it('restores a multisig with its threshold and extended public keys', async () => {
    const { aesEncrypt } = jest.requireMock('@/utils/crypto') as {
      aesEncrypt: jest.Mock
    }
    const secrets = [0, 1, 2].map((index) => ({
      extendedPublicKey: `xpub${index}`,
      fingerprint: `0000000${index}`,
      mnemonic: `seed ${index}`
    }))
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'acc-multisig',
            keys: secrets.map((secret, index) => ({
              creationType: 'importMnemonic',
              index,
              name: `k${index}`,
              scriptVersion: 'P2WSH',
              ...backupKeySecretFields(secret)
            })),
            keysRequired: 2,
            name: 'Two of three',
            network: 'bitcoin',
            policyType: 'multisig'
          }
        ],
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    expect(addAccount).toHaveBeenCalledWith(
      expect.objectContaining({ keyCount: 3, keysRequired: 2 })
    )
    expect(
      aesEncrypt.mock.calls.map(([stored]) => JSON.parse(stored))
    ).toStrictEqual(secrets)
  })

  it('refuses a WIF key whose private key is out of range', async () => {
    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'acc-wif',
            keys: [
              {
                creationType: 'importWif',
                index: 0,
                name: 'k1',
                privateKey: '00'.repeat(32),
                privateKeyCompressed: true,
                scriptVersion: 'P2WPKH'
              }
            ],
            name: 'Paper wallet',
            network: 'bitcoin',
            policyType: 'singlesig'
          }
        ],
        version: 1
      })
    )

    expect(result).toStrictEqual({
      error: 'Key missing seed data',
      success: false
    })
    expect(addAccount).not.toHaveBeenCalled()
  })

  it('applies a known mnemonic word list and ignores an unknown one', async () => {
    const { setMnemonicWordList } = useSettingsStore.getState()

    await expect(
      performRecoverOverwrite(backupWithWordList('klingon'))
    ).resolves.toStrictEqual({ success: true })
    expect(setMnemonicWordList).not.toHaveBeenCalled()

    await expect(
      performRecoverOverwrite(backupWithWordList('spanish'))
    ).resolves.toStrictEqual({ success: true })
    expect(setMnemonicWordList).toHaveBeenCalledWith('spanish')
  })

  it('restores bitcoin backend data from serverSettings', async () => {
    const bitcoinServer = {
      backend: 'rpc' as const,
      name: 'Core',
      network: 'bitcoin' as const,
      rpcCredentials: { password: 'p', username: 'u' },
      url: 'http://127.0.0.1:8332'
    }
    const bitcoinConfig = {
      connectionMode: 'manual' as const,
      connectionTestInterval: 10,
      retries: 3,
      stopGap: 20,
      timeDiffBeforeAutoSync: 5,
      timeout: 8
    }

    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [],
        serverSettings: {
          configs: {
            bitcoin: { config: bitcoinConfig, server: bitcoinServer }
          },
          configsMempool: {
            bitcoin: 'https://mempool.example',
            signet: '',
            testnet: ''
          },
          customServers: [],
          selectedNetwork: 'bitcoin'
        },
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    expect(setSelectedNetwork).toHaveBeenCalledWith('bitcoin')
    expect(updateServer).toHaveBeenCalledWith(
      'bitcoin',
      expect.objectContaining(bitcoinServer)
    )
    expect(updateConfig).toHaveBeenCalledWith(
      'bitcoin',
      expect.objectContaining(bitcoinConfig)
    )
    expect(updateConfigMempool).toHaveBeenCalledWith(
      'bitcoin',
      'https://mempool.example'
    )
    expect(setRestoredPublicServerName).not.toHaveBeenCalled()
  })

  it('does not hold syncs when the backup keeps the public server in use', async () => {
    const { useBlockchainStore } = jest.requireMock('@/store/blockchain') as {
      useBlockchainStore: { getState: jest.Mock }
    }
    const mempool = {
      backend: 'esplora' as const,
      name: 'Mempool',
      network: 'bitcoin' as const,
      url: 'https://mempool.space/api'
    }
    const state = useBlockchainStore.getState()
    useBlockchainStore.getState.mockReturnValue({
      ...state,
      configs: {
        ...state.configs,
        bitcoin: { ...state.configs.bitcoin, server: mempool }
      }
    })

    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [],
        serverSettings: {
          configs: {
            bitcoin: {
              config: {
                connectionMode: 'auto',
                connectionTestInterval: 60,
                retries: 1,
                stopGap: 20,
                timeDiffBeforeAutoSync: 5,
                timeout: 8
              },
              server: { ...mempool, name: 'Default bitcoin' }
            }
          },
          configsMempool: { bitcoin: '', signet: '', testnet: '' },
          customServers: [],
          selectedNetwork: 'bitcoin'
        },
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    expect(setRestoredPublicServerName).not.toHaveBeenCalled()
  })

  it('restores lightning node data from the lightning section', async () => {
    const { useLightningStore } = jest.requireMock('@/store/lightning') as {
      useLightningStore: { getState: jest.Mock }
    }
    const setConfig = jest.fn()
    const setChannels = jest.fn()
    const setConnected = jest.fn()
    const setNodeInfo = jest.fn()
    const setLastSync = jest.fn()
    useLightningStore.getState.mockReturnValue({
      clearConfig: jest.fn(),
      setChannels,
      setConfig,
      setConnected,
      setLastSync,
      setNodeInfo
    })

    const config = {
      cert: 'cert',
      macaroon: 'mac',
      url: 'https://lnd.example:8080'
    }
    const nodeInfo = {
      alias: 'satsigner',
      best_header_timestamp: '1',
      block_hash: 'h',
      block_height: 1,
      chains: [{ chain: 'bitcoin', network: 'mainnet' }],
      commit_hash: 'abc',
      identity_pubkey: '02ab',
      num_active_channels: 0,
      num_peers: 0,
      synced_to_chain: true,
      uris: [],
      version: '0.18'
    }

    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [],
        lightning: {
          channels: [],
          config,
          isConnected: true,
          nodeInfo
        },
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    expect(setConfig).toHaveBeenCalledWith(config)
    expect(setNodeInfo).toHaveBeenCalledWith(nodeInfo)
    expect(setChannels).toHaveBeenCalledWith([])
    expect(setConnected).toHaveBeenCalledWith(true)
  })

  it('rolls back accounts and secrets on disk when the keychain write fails', async () => {
    const { storeKeySecret, deleteEcashMnemonic } = jest.requireMock(
      '@/storage/encrypted'
    ) as { deleteEcashMnemonic: jest.Mock; storeKeySecret: jest.Mock }
    const { rollbackPersistedState, snapshotPersistedState } = jest.requireMock(
      '@/utils/restoreRollback'
    ) as {
      rollbackPersistedState: jest.Mock
      snapshotPersistedState: jest.Mock
    }
    const { deleteLeftoverArkDatadirs } = jest.requireMock(
      '@/utils/arkBackup'
    ) as { deleteLeftoverArkDatadirs: jest.Mock }
    const { useEcashStore } = jest.requireMock('@/store/ecash') as {
      useEcashStore: { getState: jest.Mock }
    }
    useEcashStore.getState.mockReturnValue({
      ...useEcashStore.getState(),
      accounts: [{ id: 'old-ecash' }]
    })
    const persisted = {
      accounts: [{ id: 'old-account' }],
      arkMnemonics: [],
      ecashMnemonics: [{ accountId: 'old-ecash', mnemonic: 'old words' }],
      keySecrets: [{ accountId: 'old-account', index: 0, iv: 'i', secret: 's' }]
    }
    snapshotPersistedState.mockResolvedValueOnce(persisted)
    storeKeySecret.mockRejectedValueOnce(new Error('keychain full'))

    const result = await performRecoverOverwrite(
      minimalBackup({ ecash: { mnemonics: { 'new-ecash': 'new words' } } })
    )

    expect(result).toStrictEqual({ error: 'keychain full', success: false })
    expect(rollbackPersistedState).toHaveBeenCalledWith(persisted, {
      arkAccountIds: [],
      ecashAccountIds: ['new-ecash'],
      nostrIdentityNpubs: [],
      restoredAccounts: [{ id: 'acc-1', keyIndexes: [0] }]
    })
    expect(deleteEcashMnemonic).not.toHaveBeenCalled()
    expect(deleteLeftoverArkDatadirs).not.toHaveBeenCalled()
    expect(cancelAllAccountSyncs).toHaveBeenCalledTimes(1)
    expect(settleCancelledSyncStatuses).toHaveBeenCalledTimes(1)
  })

  it('puts nostr identity secrets back on disk when the restore fails after clearing them', async () => {
    const encrypted = jest.requireMock('@/storage/encrypted') as {
      deleteNostrIdentitySecret: jest.Mock
      getNostrIdentitySecret: jest.Mock
      storeNostrIdentitySecret: jest.Mock
    }
    const rollback = jest.requireMock('@/utils/restoreRollback') as {
      rollbackPersistedState: jest.Mock
      snapshotPersistedState: jest.Mock
    }
    const actualRollback = jest.requireActual<
      typeof import('@/utils/restoreRollback')
    >('@/utils/restoreRollback')
    rollback.snapshotPersistedState.mockImplementationOnce(
      actualRollback.snapshotPersistedState
    )
    rollback.rollbackPersistedState.mockImplementationOnce(
      actualRollback.rollbackPersistedState
    )
    const { restoreArkStoreFromBackup } = jest.requireMock(
      '@/utils/arkBackup'
    ) as { restoreArkStoreFromBackup: jest.Mock }
    const { useAccountsStore } = jest.requireMock('@/store/accounts') as {
      useAccountsStore: { getState: jest.Mock }
    }
    const { useNostrIdentityStore } = jest.requireMock(
      '@/store/nostrIdentity'
    ) as { useNostrIdentityStore: { getState: jest.Mock } }
    useAccountsStore.getState.mockReturnValue({
      accounts: [],
      addAccount,
      deleteAccounts
    })
    useNostrIdentityStore.getState.mockReturnValue({
      addIdentity,
      clearAll: clearAllIdentities,
      identities: [{ npub: 'npub1old' }],
      setActiveIdentity,
      setRelays
    })
    encrypted.getNostrIdentitySecret.mockResolvedValueOnce({
      iv: 'old-iv',
      secret: 'old-cipher'
    })
    restoreArkStoreFromBackup.mockImplementationOnce(() => {
      throw new Error('ark store broken')
    })

    const result = await performRecoverOverwrite(
      minimalBackup({
        nostrIdentities: {
          activeIdentityNpub: null,
          identities: [{ npub: 'npub1backup' }],
          relays: []
        }
      })
    )

    expect(result).toStrictEqual({ error: 'ark store broken', success: false })
    expect(clearAllIdentities).toHaveBeenCalledTimes(1)
    expect(encrypted.storeNostrIdentitySecret).toHaveBeenCalledWith(
      'npub1old',
      'old-cipher',
      'old-iv'
    )
    expect(encrypted.deleteNostrIdentitySecret).toHaveBeenCalledWith(
      'npub1backup'
    )
  })

  it('puts ark swap jobs, exit claims and drafts back when the restore fails', async () => {
    const { storeKeySecret } = jest.requireMock('@/storage/encrypted') as {
      storeKeySecret: jest.Mock
    }
    const { useArkSwapsStore } = jest.requireMock('@/store/arkSwaps') as {
      useArkSwapsStore: { getState: jest.Mock; setState: jest.Mock }
    }
    const { useArkExitClaimsStore } = jest.requireMock(
      '@/store/arkExitClaims'
    ) as {
      useArkExitClaimsStore: { getState: jest.Mock; setState: jest.Mock }
    }
    const { useTransactionBuilderStore } = jest.requireMock(
      '@/store/transactionBuilder'
    ) as {
      useTransactionBuilderStore: { getState: jest.Mock; setState: jest.Mock }
    }
    const swaps = { jobs: [{ id: 'swap-1' }] }
    const exitClaims = { claims: [{ id: 'claim-1' }] }
    const draft = { clearAllData: jest.fn(), inputs: [{ txid: 'draft-input' }] }
    useArkSwapsStore.getState.mockReturnValue(swaps)
    useArkExitClaimsStore.getState.mockReturnValue(exitClaims)
    useTransactionBuilderStore.getState.mockReturnValue(draft)
    storeKeySecret.mockRejectedValueOnce(new Error('keychain full'))

    const result = await performRecoverOverwrite(minimalBackup())

    expect(result).toStrictEqual({ error: 'keychain full', success: false })
    expect(useArkSwapsStore.setState).toHaveBeenCalledWith(swaps, true)
    expect(useArkExitClaimsStore.setState).toHaveBeenCalledWith(
      exitClaims,
      true
    )
    expect(useTransactionBuilderStore.setState).toHaveBeenCalledWith(
      draft,
      true
    )
  })

  it('reports an incomplete rollback when every rollback attempt fails', async () => {
    const { storeKeySecret } = jest.requireMock('@/storage/encrypted') as {
      storeKeySecret: jest.Mock
    }
    const { rollbackPersistedState } = jest.requireMock(
      '@/utils/restoreRollback'
    ) as { rollbackPersistedState: jest.Mock }
    storeKeySecret.mockRejectedValueOnce(new Error('keychain full'))
    rollbackPersistedState.mockRejectedValue(new Error('disk gone'))

    const result = await performRecoverOverwrite(minimalBackup())

    rollbackPersistedState.mockResolvedValue(undefined)
    expect(result).toStrictEqual({
      error: 'keychain full',
      rollbackIncomplete: true,
      success: false
    })
    expect(rollbackPersistedState).toHaveBeenCalledTimes(
      RESTORE_ROLLBACK_ATTEMPTS
    )
  })

  it('retries a rollback that fails once and reports a plain failure', async () => {
    const { storeKeySecret } = jest.requireMock('@/storage/encrypted') as {
      storeKeySecret: jest.Mock
    }
    const { rollbackPersistedState } = jest.requireMock(
      '@/utils/restoreRollback'
    ) as { rollbackPersistedState: jest.Mock }
    storeKeySecret.mockRejectedValueOnce(new Error('keychain full'))
    rollbackPersistedState.mockRejectedValueOnce(new Error('busy'))

    const result = await performRecoverOverwrite(minimalBackup())

    expect(result).toStrictEqual({ error: 'keychain full', success: false })
    expect(rollbackPersistedState).toHaveBeenCalledTimes(2)
  })

  it('changes nothing when the persisted state cannot be snapshotted', async () => {
    const { storeKeySecret } = jest.requireMock('@/storage/encrypted') as {
      storeKeySecret: jest.Mock
    }
    const { snapshotPersistedState } = jest.requireMock(
      '@/utils/restoreRollback'
    ) as { snapshotPersistedState: jest.Mock }
    snapshotPersistedState.mockRejectedValueOnce(
      new Error('secure storage locked')
    )

    const result = await performRecoverOverwrite(minimalBackup())

    expect(result).toStrictEqual({
      error: 'secure storage locked',
      success: false
    })
    expect(deleteAccounts).not.toHaveBeenCalled()
    expect(storeKeySecret).not.toHaveBeenCalled()
  })

  it('deletes leftover secrets only after a successful restore', async () => {
    const { deleteEcashMnemonic } = jest.requireMock('@/storage/encrypted') as {
      deleteEcashMnemonic: jest.Mock
    }
    const { useEcashStore } = jest.requireMock('@/store/ecash') as {
      useEcashStore: { getState: jest.Mock }
    }
    useEcashStore.getState.mockReturnValue({
      ...useEcashStore.getState(),
      accounts: [{ id: 'old-ecash' }]
    })

    const result = await performRecoverOverwrite(minimalBackup())

    expect(result).toStrictEqual({ success: true })
    expect(deleteEcashMnemonic).toHaveBeenCalledWith('old-ecash')
    expect(cancelAllAccountSyncs).toHaveBeenCalledTimes(1)
    expect(settleCancelledSyncStatuses).not.toHaveBeenCalled()
  })

  it('restores ark mnemonics, labels, and store, ignoring legacy datadirs', async () => {
    const { storeArkMnemonic, deleteArkMnemonic } = jest.requireMock(
      '@/storage/encrypted'
    ) as {
      deleteArkMnemonic: jest.Mock
      storeArkMnemonic: jest.Mock
    }
    const {
      releaseArkWalletsForRestore,
      deleteLeftoverArkDatadirs,
      restoreArkLabelsFromBackup,
      restoreArkStoreFromBackup
    } = jest.requireMock('@/utils/arkBackup') as {
      releaseArkWalletsForRestore: jest.Mock
      deleteLeftoverArkDatadirs: jest.Mock
      restoreArkLabelsFromBackup: jest.Mock
      restoreArkStoreFromBackup: jest.Mock
    }
    const { useArkStore } = jest.requireMock('@/store/ark') as {
      useArkStore: { getState: jest.Mock }
    }
    useArkStore.getState.mockReturnValue({
      accounts: [{ id: 'old-ark', serverId: 'second' }],
      addAccount: jest.fn(),
      clearAllData: clearAllDataArk
    })

    const arkAccount = {
      bitcoinAccountId: 'acc-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      id: 'ark-1',
      name: 'Ark',
      network: 'signet',
      serverId: 'second'
    }
    const labels = {
      'ark-1': {
        'movement:7': { label: 'coffee', ref: 'movement:7', type: 'tx' }
      }
    }
    const datadirs = {
      'ark-1': { files: [{ base64: 'ZGI=', filename: 'bark.db' }] }
    }

    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [
          {
            id: 'acc-1',
            keys: [{ index: 0, name: 'k1', seedWords: 'abandon abandon' }],
            name: 'Wallet',
            network: 'bitcoin',
            policyType: 'singlesig'
          }
        ],
        ark: {
          accounts: [arkAccount],
          datadirs,
          labels,
          mnemonics: { 'ark-1': 'ark seed words' }
        },
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    expect(restoreArkStoreFromBackup).toHaveBeenCalledWith(
      expect.objectContaining({
        accounts: [arkAccount],
        labels,
        mnemonics: { 'ark-1': 'ark seed words' }
      })
    )
    expect(restoreArkLabelsFromBackup).toHaveBeenCalledWith(
      labels,
      ['old-ark'],
      ['ark-1']
    )
    expect(storeArkMnemonic).toHaveBeenCalledWith('ark-1', 'ark seed words')
    expect(deleteArkMnemonic).toHaveBeenCalledWith('old-ark')
    expect(releaseArkWalletsForRestore).toHaveBeenCalledWith([
      { id: 'old-ark', serverId: 'second' }
    ])
    expect(deleteLeftoverArkDatadirs).toHaveBeenCalledWith(['old-ark'])
  })

  it('restores ark account metadata from old backups without mnemonics or datadirs', async () => {
    const { storeArkMnemonic } = jest.requireMock('@/storage/encrypted') as {
      storeArkMnemonic: jest.Mock
    }
    const {
      restoreArkStoreFromBackup,
      restoreArkLabelsFromBackup,
      deleteLeftoverArkDatadirs
    } = jest.requireMock('@/utils/arkBackup') as {
      deleteLeftoverArkDatadirs: jest.Mock
      restoreArkLabelsFromBackup: jest.Mock
      restoreArkStoreFromBackup: jest.Mock
    }

    const arkAccount = {
      bitcoinAccountId: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      id: 'ark-1',
      name: 'Ark',
      network: 'signet',
      serverId: 'second'
    }

    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [],
        ark: { accounts: [arkAccount] },
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    expect(restoreArkStoreFromBackup).toHaveBeenCalledWith({
      accounts: [arkAccount]
    })
    expect(restoreArkLabelsFromBackup).toHaveBeenCalledWith(
      undefined,
      [],
      ['ark-1']
    )
    expect(storeArkMnemonic).not.toHaveBeenCalled()
    expect(deleteLeftoverArkDatadirs).toHaveBeenCalledWith([])
  })

  it('restores when ark is present without an accounts array', async () => {
    const { useArkStore } = jest.requireMock('@/store/ark') as {
      useArkStore: { getState: jest.Mock }
    }
    useArkStore.getState.mockReturnValue({
      accounts: [{ id: 'old-ark', serverId: 'second' }],
      addAccount: jest.fn(),
      clearAllData: clearAllDataArk
    })
    const {
      releaseArkWalletsForRestore,
      deleteLeftoverArkDatadirs,
      restoreArkLabelsFromBackup,
      restoreArkStoreFromBackup
    } = jest.requireMock('@/utils/arkBackup') as {
      releaseArkWalletsForRestore: jest.Mock
      deleteLeftoverArkDatadirs: jest.Mock
      restoreArkLabelsFromBackup: jest.Mock
      restoreArkStoreFromBackup: jest.Mock
    }

    const result = await performRecoverOverwrite(
      JSON.stringify({
        accounts: [],
        ark: {},
        settings: {
          currencyUnit: 'sats',
          mnemonicWordList: 'english',
          useZeroPadding: false
        },
        version: 1
      })
    )

    expect(result).toStrictEqual({ success: true })
    expect(restoreArkStoreFromBackup).toHaveBeenCalledWith({})
    expect(releaseArkWalletsForRestore).toHaveBeenCalledWith([
      { id: 'old-ark', serverId: 'second' }
    ])
    expect(restoreArkLabelsFromBackup).toHaveBeenCalledWith(
      undefined,
      ['old-ark'],
      []
    )
    expect(deleteLeftoverArkDatadirs).toHaveBeenCalledWith(['old-ark'])
  })

  it('rejects malformed nostrIdentities before mutating stores', async () => {
    const result = await performRecoverOverwrite(
      minimalBackup({
        nostrIdentities: { identities: null }
      })
    )

    expect(result).toStrictEqual({
      error: 'Backup nostr identities are invalid',
      success: false
    })
    expect(deleteAccounts).not.toHaveBeenCalled()
  })

  it('rejects duplicate key indexes before mutating stores', async () => {
    const payload = JSON.parse(minimalBackup()) as {
      accounts: { keys: unknown[] }[]
    }
    payload.accounts[0].keys.push({ ...payload.accounts[0].keys[0] })

    const result = await performRecoverOverwrite(JSON.stringify(payload))

    expect(result).toStrictEqual({
      error: 'Backup account contains duplicate key index',
      success: false
    })
    expect(deleteAccounts).not.toHaveBeenCalled()
  })

  it('restores a legacy v1 backup with no passwordProtected or lockedData fields', async () => {
    const legacyBackup = JSON.stringify({
      accounts: [
        {
          id: 'legacy-1',
          keys: [
            {
              creationType: 'importMnemonic',
              index: 0,
              name: 'Key 1',
              scriptVersion: 'P2WPKH',
              seedWords:
                'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
            }
          ],
          labels: {
            tx1: { label: 'Coffee', ref: 'tx1', type: 'tx' }
          },
          name: 'Legacy Mainnet',
          network: 'bitcoin',
          policyType: 'singlesig'
        }
      ],
      settings: {
        currencyUnit: 'sats',
        mnemonicWordList: 'english',
        useZeroPadding: false
      },
      version: 1
    })

    const result = await performRecoverOverwrite(legacyBackup)

    expect(result).toStrictEqual({ success: true })
    expect(addAccount).toHaveBeenCalledTimes(1)
    const restored = addAccount.mock.calls[0][0] as {
      id: string
      name: string
      passwordProtected: boolean
      labels: Record<string, { label: string }>
    }
    expect(restored.id).toBe('legacy-1')
    expect(restored.name).toBe('Legacy Mainnet')
    expect(restored.passwordProtected).toBe(false)
    expect(restored.labels.tx1?.label).toBe('Coffee')
  })

  it('restores a pre-vault password-protected backup that has lockedSecret without lockedData', async () => {
    const preVaultLockedBackup = JSON.stringify({
      accounts: [
        {
          id: 'locked-legacy-1',
          keys: [
            {
              creationType: 'importMnemonic',
              index: 0,
              lockedSecret: {
                extendedPublicKey: 'xpub-old',
                locked: {
                  cipher: 'sealed',
                  iv: 'iv',
                  kdf: 'pbkdf2:i=600000',
                  salt: 'salt',
                  tag: 'tag',
                  v: 1
                },
                walletDescriptors: ['wpkh(xpub/0/*)', 'wpkh(xpub/1/*)']
              },
              name: 'Key 1',
              scriptVersion: 'P2WPKH'
            }
          ],
          name: 'Protected Legacy',
          network: 'bitcoin',
          policyType: 'singlesig'
        }
      ],
      settings: {
        currencyUnit: 'sats',
        mnemonicWordList: 'english',
        useZeroPadding: false
      },
      version: 1
    })

    const result = await performRecoverOverwrite(preVaultLockedBackup)

    expect(result).toStrictEqual({ success: true })
    expect(addAccount).toHaveBeenCalledTimes(1)
    const restored = addAccount.mock.calls[0][0] as {
      id: string
      passwordProtected: boolean
    }
    expect(restored.id).toBe('locked-legacy-1')
    expect(restored.passwordProtected).toBe(true)
  })
})
