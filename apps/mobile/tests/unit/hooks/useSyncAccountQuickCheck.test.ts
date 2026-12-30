import { createElement } from 'react'
import { BdkWallet, Network } from 'react-native-bdk-sdk'
import { act, create } from 'react-test-renderer'

import { readAddressActivity } from '@/api/addressActivity'
import { supportsPartialScriptSync, syncWallet } from '@/api/bdk'
import * as bdkWalletMappers from '@/api/bdkWalletMappers'
import useSyncAccountWithWallet from '@/hooks/useSyncAccountWithWallet'
import {
  clearAccountStatusHashCache,
  getAccountStatusHashCache,
  mergeAccountStatusHashCache
} from '@/storage/electrumStatusCache'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import type { Account } from '@/types/models/Account'
import type { Address } from '@/types/models/Address'
import {
  cancelAllAccountSyncs,
  waitForAccountSyncWork
} from '@/utils/accountSyncRuns'
import { walletForServerChain } from '@/utils/accountWallets'
import { resolveHistoricalPrices } from '@/utils/resolveHistoricalPrices'

jest.mock<typeof import('@/api/addressActivity')>(
  '@/api/addressActivity',
  () => ({ readAddressActivity: jest.fn() })
)

jest.mock<typeof import('@/utils/resolveHistoricalPrices')>(
  '@/utils/resolveHistoricalPrices',
  () => ({ resolveHistoricalPrices: jest.fn(() => Promise.resolve({})) })
)

jest.mock<typeof import('@/api/bdk')>('@/api/bdk', () => ({
  supportsPartialScriptSync: jest.fn(() => false),
  syncWallet: jest.fn(() => Promise.resolve())
}))

jest.mock<typeof import('@/utils/accountWallets')>(
  '@/utils/accountWallets',
  () => ({
    loadAccountWallets: jest.fn(),
    walletForServerChain: jest.fn((_account, wallet) => Promise.resolve(wallet))
  })
)

jest.mock<typeof import('sonner-native')>('sonner-native', () => ({
  toast: { error: jest.fn() }
}))

jest.mock<typeof import('@/store/price')>('@/store/price', () => {
  const { create: createStore } =
    jest.requireActual<typeof import('zustand')>('zustand')
  return { usePriceStore: createStore(() => ({ fiatCurrency: 'USD' })) }
})

jest.mock<typeof import('@/store/accounts')>('@/store/accounts', () => {
  const { create: createStore } =
    jest.requireActual<typeof import('zustand')>('zustand')
  return {
    useAccountsStore: createStore<{
      accounts: Account[]
      setSyncProgress: jest.Mock
      setSyncStatus: (id: string, syncStatus: Account['syncStatus']) => void
    }>((set) => ({
      accounts: [],
      setSyncProgress: jest.fn(),
      setSyncStatus: (id, syncStatus) =>
        set((state) => ({
          accounts: state.accounts.map((account) =>
            account.id === id ? { ...account, syncStatus } : account
          )
        }))
    }))
  }
})

jest.mock<typeof import('@/store/blockchain')>('@/store/blockchain', () => {
  const { create: createStore } =
    jest.requireActual<typeof import('zustand')>('zustand')
  return {
    useBlockchainStore: createStore(() => ({
      configs: {
        signet: {
          config: { connectionMode: 'auto', stopGap: 2 },
          server: {
            backend: 'electrum',
            name: 'electrum',
            network: 'signet',
            url: 'ssl://electrum.example.com:50002'
          }
        }
      },
      lastKnownBlockHeight: 100,
      selectedNetwork: 'signet',
      setLastKnownBlockHeight: jest.fn()
    }))
  }
})

const SYNCED_AT = new Date(Date.now() - 60 * 60_000)

function makeAddress(index: number, transactions: string[] = []): Address {
  return {
    address: `external-${index}`,
    index,
    keychain: 'external',
    label: '',
    summary: { balance: 0, satsInMempool: 0, transactions: 0, utxos: 0 },
    transactions,
    utxos: []
  }
}

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    addresses: [makeAddress(0, ['a']), makeAddress(1), makeAddress(2)],
    createdAt: new Date(0),
    displayIndex: 0,
    id: 'acc',
    keyCount: 1,
    keys: [
      {
        creationType: 'importMnemonic',
        index: 0,
        iv: 'iv',
        scriptVersion: 'P2WPKH',
        secret: 'encrypted'
      }
    ],
    keysRequired: 1,
    labels: {},
    lastFullCheckAt: SYNCED_AT,
    lastSyncedAt: SYNCED_AT,
    name: 'acc',
    network: 'signet',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date(0),
      relays: [],
      syncStart: new Date(0),
      trustedMemberDevices: []
    },
    policyType: 'singlesig',
    summary: {
      balance: 0,
      numberOfAddresses: 3,
      numberOfTransactions: 1,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [
      {
        blockHeight: 90,
        id: 'a',
        lockTimeEnabled: false,
        prices: {},
        received: 1000,
        sent: 0,
        type: 'receive',
        vin: [],
        vout: []
      }
    ],
    utxos: [],
    ...overrides
  }
}

const UNCHANGED = [
  { address: 'external-1', confirmedCount: 0, unconfirmedTxids: [] },
  { address: 'external-2', confirmedCount: 0, unconfirmedTxids: [] }
]

function renderWalletSync() {
  const result: {
    current: ReturnType<typeof useSyncAccountWithWallet> | null
  } = { current: null }
  function Harness() {
    result.current = useSyncAccountWithWallet()
    return null
  }
  act(() => {
    create(createElement(Harness))
  })
  return result
}

const wallet = new BdkWallet('', undefined, Network.Signet, '')
const KNOWN_TX_HEX = '00'

function giveWalletItsHistory() {
  jest.mocked(wallet.getTx).mockReturnValue(KNOWN_TX_HEX)
}

describe('useSyncAccountWithWallet quick check', () => {
  beforeEach(() => {
    useBlockchainStore.setState(useBlockchainStore.getInitialState(), true)
    giveWalletItsHistory()
    cancelAllAccountSyncs()
    jest.mocked(readAddressActivity).mockReset()
    jest.mocked(syncWallet).mockClear()
    jest.mocked(walletForServerChain).mockClear()
  })

  it('skips the full sync when nothing changed', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    jest.mocked(readAddressActivity).mockResolvedValue(UNCHANGED)
    const hook = renderWalletSync()

    const result = await hook.current?.syncAccountWithWallet(account, wallet)

    expect(readAddressActivity).toHaveBeenCalledWith(
      expect.objectContaining({ backend: 'electrum' }),
      ['external-1', 'external-2'],
      expect.anything()
    )
    expect(syncWallet).not.toHaveBeenCalled()
    expect(result?.syncStatus).toBe('synced')
    expect(result?.lastSyncedAt?.getTime()).toBeGreaterThan(SYNCED_AT.getTime())
    expect(result?.lastFullCheckAt).toStrictEqual(SYNCED_AT)
  })

  it('syncs when the quick check finds a payment', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    jest
      .mocked(readAddressActivity)
      .mockResolvedValue([
        { address: 'external-1', confirmedCount: 1, unconfirmedTxids: [] },
        UNCHANGED[1]
      ])
    const hook = renderWalletSync()

    const result = await hook.current?.syncAccountWithWallet(account, wallet)

    expect(syncWallet).toHaveBeenCalledTimes(1)
    expect(result?.lastFullCheckAt?.getTime()).toBeGreaterThan(
      SYNCED_AT.getTime()
    )
  })

  it('uses targeted partial sync and preserves lastFullCheckAt when BDK SDK PR #24 is available', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    jest.mocked(supportsPartialScriptSync).mockReturnValueOnce(true)
    jest
      .mocked(readAddressActivity)
      .mockResolvedValue([
        { address: 'external-1', confirmedCount: 1, unconfirmedTxids: [] },
        UNCHANGED[1]
      ])
    const hook = renderWalletSync()

    const result = await hook.current?.syncAccountWithWallet(account, wallet)

    expect(syncWallet).toHaveBeenCalledTimes(1)
    const [firstCall] = jest.mocked(syncWallet).mock.calls
    const syncOptions = firstCall.at(10)
    expect(syncOptions?.partialTarget).toStrictEqual({
      outpoints: [],
      scripts: [
        { index: 1, keychain: 'external' },
        { index: 2, keychain: 'external' }
      ],
      txids: []
    })
    // Partial sync does not claim to have checked every historical address.
    expect(result?.lastFullCheckAt).toStrictEqual(SYNCED_AT)
    expect(result?.lastSyncedAt?.getTime()).toBeGreaterThan(SYNCED_AT.getTime())
  })

  it('syncs when the quick check cannot reach the server', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    jest.mocked(readAddressActivity).mockRejectedValue(new Error('offline'))
    const hook = renderWalletSync()

    await hook.current?.syncAccountWithWallet(account, wallet)

    expect(syncWallet).toHaveBeenCalledTimes(1)
  })

  it('checks every address when asked to', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    const hook = renderWalletSync()

    await hook.current?.checkAllAccountAddresses(account, wallet)

    expect(readAddressActivity).not.toHaveBeenCalled()
    expect(syncWallet).toHaveBeenCalledTimes(1)
  })

  it('checks every address when the account has never synced', async () => {
    const account = makeAccount({
      lastFullCheckAt: undefined,
      lastSyncedAt: undefined
    })
    useAccountsStore.setState({ accounts: [account] })
    const hook = renderWalletSync()

    await hook.current?.syncAccountWithWallet(account, wallet)

    expect(readAddressActivity).not.toHaveBeenCalled()
    expect(syncWallet).toHaveBeenCalledTimes(1)
  })

  it('scans every address when the wallet holds another chain', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    const otherChainWallet = new BdkWallet('', undefined, Network.Signet, '')
    jest.mocked(walletForServerChain).mockResolvedValueOnce(otherChainWallet)
    jest.mocked(readAddressActivity).mockResolvedValue(UNCHANGED)
    const hook = renderWalletSync()

    await hook.current?.syncAccountWithWallet(account, wallet)

    expect(walletForServerChain).toHaveBeenCalledTimes(1)
    expect(readAddressActivity).not.toHaveBeenCalled()
    expect(syncWallet).toHaveBeenCalledTimes(1)
    expect(jest.mocked(syncWallet).mock.calls[0][0]).toBe(otherChainWallet)
    expect(jest.mocked(syncWallet).mock.calls[0][4]).toBe(true)
  })

  it('syncs every known address when the wallet lost the account history', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    jest.mocked(wallet.getTx).mockReturnValue(undefined)
    jest.mocked(readAddressActivity).mockResolvedValue(UNCHANGED)
    const reveal = jest.spyOn(bdkWalletMappers, 'revealKnownAddresses')
    const hook = renderWalletSync()

    await hook.current?.syncAccountWithWallet(account, wallet)

    expect(readAddressActivity).not.toHaveBeenCalled()
    expect(reveal).toHaveBeenCalledWith(wallet, account, expect.any(Number))
    expect(syncWallet).toHaveBeenCalledTimes(1)
    const [firstCall] = jest.mocked(syncWallet).mock.calls
    expect(firstCall[0]).toBe(wallet)
    expect(firstCall[4]).toBe(false)
    expect(firstCall.at(10)?.partialTarget).toBeUndefined()
    reveal.mockRestore()
  })

  it('reveals the known addresses before an RPC scan rebuilds lost history', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    const { configs } = useBlockchainStore.getState()
    useBlockchainStore.setState({
      configs: {
        ...configs,
        signet: {
          ...configs.signet,
          server: {
            backend: 'rpc',
            name: 'node',
            network: 'signet',
            url: 'http://127.0.0.1:38332'
          }
        }
      }
    })
    jest.mocked(wallet.getTx).mockReturnValue(undefined)
    const reveal = jest.spyOn(bdkWalletMappers, 'revealKnownAddresses')
    const hook = renderWalletSync()

    await hook.current?.syncAccountWithWallet(account, wallet)

    expect(reveal).toHaveBeenCalledWith(wallet, account, expect.any(Number))
    expect(syncWallet).toHaveBeenCalledTimes(1)
    expect(jest.mocked(syncWallet).mock.calls[0][4]).toBe(true)
    reveal.mockRestore()
  })

  it('quick-checks an account already synced before lastFullCheckAt existed', async () => {
    const account = makeAccount({ lastFullCheckAt: undefined })
    useAccountsStore.setState({ accounts: [account] })
    jest.mocked(readAddressActivity).mockResolvedValue(UNCHANGED)
    const hook = renderWalletSync()

    const result = await hook.current?.syncAccountWithWallet(account, wallet)

    expect(readAddressActivity).toHaveBeenCalledTimes(1)
    expect(syncWallet).not.toHaveBeenCalled()
    expect(result?.syncStatus).toBe('synced')
  })

  it('resets stale sync progress before starting a new sync', async () => {
    const account = makeAccount({
      syncProgress: { tasksDone: 12, totalTasks: 40 }
    })
    useAccountsStore.setState({ accounts: [account] })
    const { setSyncProgress } = useAccountsStore.getState()
    jest.mocked(setSyncProgress).mockClear()
    jest.mocked(readAddressActivity).mockResolvedValue(UNCHANGED)
    const hook = renderWalletSync()

    await hook.current?.syncAccountWithWallet(account, wallet)

    expect(setSyncProgress).toHaveBeenNthCalledWith(1, 'acc', {
      tasksDone: 0,
      totalTasks: 0
    })
  })

  it('gives a sync already running to a request that shares its result', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    const { promise: gate, resolve: release } =
      Promise.withResolvers<typeof UNCHANGED>()
    jest.mocked(readAddressActivity).mockReturnValue(gate)
    const hook = renderWalletSync()

    const background = hook.current?.syncAccountWithWallet(account, wallet)
    const shared = hook.current?.syncAccountNow(account, wallet)
    const duplicate = hook.current?.syncAccountWithWallet(account, wallet)
    release(UNCHANGED)

    await expect(background).resolves.toMatchObject({ syncStatus: 'synced' })
    await expect(shared).resolves.toMatchObject({ syncStatus: 'synced' })
    await expect(duplicate).resolves.toBeNull()
    expect(readAddressActivity).toHaveBeenCalledTimes(1)
  })
})

describe('useSyncAccountWithWallet status hash cache', () => {
  const SERVER_URL = 'ssl://electrum.example.com:50002'
  const FOUND_PAYMENT = [
    { address: 'external-1', confirmedCount: 1, unconfirmedTxids: [] },
    UNCHANGED[1]
  ]

  beforeEach(() => {
    giveWalletItsHistory()
    cancelAllAccountSyncs()
    clearAccountStatusHashCache('acc')
    jest.mocked(readAddressActivity).mockReset()
    jest.mocked(syncWallet).mockClear()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('does not cache the hashes of a sync cancelled while prices load', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    jest
      .mocked(readAddressActivity)
      .mockImplementation((_server, _addresses, options) => {
        options?.onStatusHashes?.({ 'external-1': 'hash-1' })
        return Promise.resolve(FOUND_PAYMENT)
      })
    jest.spyOn(bdkWalletMappers, 'getWalletOverview').mockReturnValue({
      addresses: account.addresses,
      summary: account.summary,
      transactions: [
        { ...account.transactions[0], timestamp: new Date(1_700_000_000_000) }
      ],
      utxos: []
    })
    const { promise: lookupStarted, resolve: markLookupStarted } =
      Promise.withResolvers<undefined>()
    const { promise: prices, resolve: releasePrices } =
      Promise.withResolvers<Record<number, number>>()
    jest.mocked(resolveHistoricalPrices).mockImplementationOnce(() => {
      markLookupStarted(undefined)
      return prices
    })
    const hook = renderWalletSync()

    const sync = hook.current?.syncAccountWithWallet(account, wallet)
    await lookupStarted
    cancelAllAccountSyncs()
    releasePrices({})

    await expect(sync).resolves.toBeNull()
    await waitForAccountSyncWork('acc', 1000)
    expect(getAccountStatusHashCache('acc', SERVER_URL)).toStrictEqual({})
  })

  it('keeps the hashes the quick check saw once the sync catches up', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    jest
      .mocked(readAddressActivity)
      .mockImplementation((_server, _addresses, options) => {
        options?.onStatusHashes?.({ 'external-1': 'hash-1' })
        return Promise.resolve(FOUND_PAYMENT)
      })
    const hook = renderWalletSync()

    await hook.current?.syncAccountWithWallet(account, wallet)

    expect(syncWallet).toHaveBeenCalledTimes(1)
    expect(getAccountStatusHashCache('acc', SERVER_URL)).toStrictEqual({
      'external-1': 'hash-1'
    })
  })

  it('drops cached hashes after a check of every address', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    mergeAccountStatusHashCache('acc', SERVER_URL, { 'external-1': null })
    const hook = renderWalletSync()

    await hook.current?.checkAllAccountAddresses(account, wallet)

    expect(syncWallet).toHaveBeenCalledTimes(1)
    expect(getAccountStatusHashCache('acc', SERVER_URL)).toStrictEqual({})
  })
})

describe('useSyncAccountWithWallet sync depth', () => {
  beforeEach(() => {
    giveWalletItsHistory()
    cancelAllAccountSyncs()
    jest.mocked(readAddressActivity).mockReset()
    jest.mocked(syncWallet).mockClear()
    jest.mocked(walletForServerChain).mockClear()
  })

  it('keeps a queued deep rescan when checking all addresses', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    const { promise: gate, resolve: release } =
      Promise.withResolvers<undefined>()
    jest.mocked(syncWallet).mockReturnValueOnce(gate)
    const hook = renderWalletSync()

    const deep = hook.current?.syncAccountWithWallet(account, wallet, true)
    const checkAll = hook.current?.checkAllAccountAddresses(account, wallet)
    release(undefined)

    await expect(deep).resolves.toMatchObject({ syncStatus: 'synced' })
    await expect(checkAll).resolves.toBeNull()
    expect(syncWallet).toHaveBeenCalledTimes(1)
    expect(jest.mocked(syncWallet).mock.calls[0][4]).toBe(true)
  })

  it('replaces a quick check with a check of every address', async () => {
    const account = makeAccount()
    useAccountsStore.setState({ accounts: [account] })
    const { promise: gate, resolve: release } =
      Promise.withResolvers<typeof UNCHANGED>()
    jest.mocked(readAddressActivity).mockReturnValueOnce(gate)
    const hook = renderWalletSync()

    const quick = hook.current?.syncAccountWithWallet(account, wallet)
    const checkAll = hook.current?.checkAllAccountAddresses(account, wallet)
    release(UNCHANGED)

    await expect(quick).resolves.toBeNull()
    await expect(checkAll).resolves.toMatchObject({ syncStatus: 'synced' })
    expect(syncWallet).toHaveBeenCalledTimes(1)
  })
})
