import * as barkModule from '@secondts/bark-react-native'

import { getArkProvider } from '@/api/ark/registry'
import '@/api/ark/providers/bark'
import {
  ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
  ARK_BOARD_PAYJOIN_NATIVE_MISSING,
  ARK_DAEMON_STOP_TIMEOUT_MS,
  ARK_EXIT_LOCK_ID,
  ARK_LEGACY_BOARD_FUNDING_MISMATCH,
  ARK_WALLET_RELEASED_WHILE_OPENING
} from '@/constants/ark'
import { useDevConsoleStore } from '@/store/devConsole'
import { getNetworkLogEntries, resetNetworkLog } from '@/tests/utils/networkLog'
import type { ArkServer, ArkWalletProvider } from '@/types/models/Ark'
import { ArkOperationBusyError, ArkSeedInUseError } from '@/utils/arkError'

// jest.config.js maps @secondts/bark-react-native to the manual mock in
// __mocks__; these test-only helpers exist there, not in the real package.
type BarkTestHelpers = {
  __countWalletNotificationListeners: () => number
  __emitWalletNotification: (event: unknown) => void
  AutoRefreshStrategy: { Delegated: number }
  extractTxFromPsbt: jest.Mock
  LogLevel: Record<'Debug' | 'Error' | 'Warn', number>
  OnchainWallet: { default_: jest.Mock }
  RoundFlowKind: Record<
    'AwaitingConfirmations' | 'DelegatedPending' | 'Ongoing' | 'Pending',
    number
  >
  setLogger: jest.Mock
  Wallet: { open: jest.Mock }
}

const {
  __countWalletNotificationListeners,
  __emitWalletNotification,
  AutoRefreshStrategy,
  extractTxFromPsbt,
  LogLevel,
  OnchainWallet,
  RoundFlowKind,
  setLogger,
  Wallet
} = barkModule as unknown as BarkTestHelpers

// The provider installs its logger on import; beforeEach clears the mocks.
const [barkLoggerInstall] = setLogger.mock.calls

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (error: Error) => void
}

function createDeferred<T>(): Deferred<T> {
  const handlers: Pick<Deferred<T>, 'reject' | 'resolve'> = {
    reject: () => {},
    resolve: () => {}
  }
  const promise = new Promise<T>((resolve, reject) => {
    handlers.resolve = resolve
    handlers.reject = reject
  })
  return {
    promise,
    reject: (error) => handlers.reject(error),
    resolve: (value) => handlers.resolve(value)
  }
}

// An open checks for running releases and creates the onchain wallet before
// it reaches Wallet.open.
function flushPromises(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve)
  })
}

const SERVER: ArkServer = {
  arkUrl: 'https://ark.test',
  esploraUrl: 'https://esplora.test',
  id: 'second',
  name: 'Second',
  network: 'signet'
}

const MNEMONIC = 'test test test test test test test test test test test junk'

// The provider refuses two open wallets on one seed, so each test account
// gets its own.
function mnemonicFor(accountId: string): string {
  return `${MNEMONIC} ${accountId}`
}

const LEGACY_BOARD_FUNDING = {
  address: 'bc1pboard',
  expiryHeight: 900_000,
  userPubkey: `02${'11'.repeat(32)}`
}

const BOARD_FUNDING = {
  ...LEGACY_BOARD_FUNDING,
  session: {
    ephemeralServerPubkey: `03${'22'.repeat(32)}`,
    serverPubNonce: '33'.repeat(66)
  }
}

const BOARD_SESSION_OPENED_AT = 1_700_000_000_000

const APP_BOARD_FUNDING = {
  ...LEGACY_BOARD_FUNDING,
  session: {
    ...BOARD_FUNDING.session,
    expiresAt: BOARD_SESSION_OPENED_AT + ARK_BOARD_COSIGN_SESSION_WINDOW_MS
  }
}

type FakeWallet = Record<string, jest.Mock>

function buildFakeWallet(overrides: Partial<FakeWallet> = {}): FakeWallet {
  return {
    allVtxos: jest.fn().mockResolvedValue([]),
    arkInfo: jest.fn().mockResolvedValue(undefined),
    balance: jest.fn(),
    bolt11Invoice: jest.fn(),
    cancelPendingRound: jest.fn().mockResolvedValue(undefined),
    estimateArkoorPaymentFee: jest.fn(),
    getExitVtxos: jest.fn().mockResolvedValue([]),
    history: jest.fn().mockResolvedValue([]),
    listAllExits: jest.fn().mockResolvedValue([]),
    lockVtxos: jest.fn().mockResolvedValue(undefined),
    newAddress: jest.fn(),
    offboardVtxos: jest.fn(),
    payLightningInvoice: jest.fn(),
    peekAddress: jest.fn(),
    pendingRecovery: jest.fn().mockResolvedValue(undefined),
    pendingRoundStates: jest.fn().mockResolvedValue([]),
    recoveryStatus: jest.fn(() => ({ tag: 'NotRun' })),
    sendArkoorPayment: jest.fn(),
    sendOnchain: jest.fn(),
    spendableVtxos: jest.fn().mockResolvedValue([]),
    sync: jest.fn().mockResolvedValue(undefined),
    unlockVtxos: jest.fn().mockResolvedValue(undefined),
    vtxos: jest.fn().mockResolvedValue([]),
    ...overrides
  }
}

function buildFakeVtxo(id: string, amountSats: bigint, expiryHeight: number) {
  return {
    amountSats,
    expiryHeight,
    id,
    kind: 'k',
    state: { tag: 'Spendable' }
  }
}

function lockedBy(id: string) {
  return { inner: { holder: { inner: { id }, tag: 'Action' } }, tag: 'Locked' }
}

function buildFakeExit(vtxoId: string, tag: string) {
  return { state: { tag }, vtxoId }
}

function buildRecoveryReport(
  buckets: { abandoned?: string[]; failed?: string[]; foreign?: string[] } = {}
) {
  const { abandoned = [], failed = [], foreign = [] } = buckets
  return {
    abandoned: { totalSats: 0n, vtxoIds: abandoned },
    failed: { totalSats: 0n, vtxoIds: failed },
    foreign: { totalSats: 0n, vtxoIds: foreign }
  }
}

const EXIT_LOCK = expect.objectContaining({
  inner: { id: ARK_EXIT_LOCK_ID },
  tag: 'Action'
})

const provider: ArkWalletProvider = getArkProvider('second')

async function openWallet(
  accountId: string,
  wallet: FakeWallet
): Promise<void> {
  Wallet.open.mockResolvedValue(wallet)
  await provider.openWallet({
    accountId,
    datadir: `/tmp/${accountId}`,
    mnemonic: mnemonicFor(accountId),
    server: SERVER
  })
}

function movementCreatedEvent(
  subsystemKind: string,
  subsystemName = '',
  paymentHash?: string
) {
  return {
    inner: {
      movement: {
        effectiveBalanceSats: 0n,
        id: 1,
        paymentHash,
        status: 'pending',
        subsystemKind,
        subsystemName
      }
    },
    tag: 'MovementCreated'
  }
}

function exitTx(tag: string) {
  return { status: { tag } }
}

describe('bark provider', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    Wallet.open.mockReset()
  })

  it('logs wallet open + sync with Ark server URL', async () => {
    resetNetworkLog()
    await openWallet('log1', buildFakeWallet())
    expect(getNetworkLogEntries()).toMatchObject([
      { event: 'arkWalletOpen', status: 'success', url: SERVER.arkUrl },
      { event: 'arkWalletSync', status: 'success', url: SERVER.arkUrl }
    ])
  })

  it('logs Esplora call, returns its value unchanged', async () => {
    await openWalletWithOnchainFeeRate('log2', 1000n)
    resetNetworkLog()
    await expect(provider.fetchOnchainFeeRate('log2')).resolves.toBe(4)
    expect(getNetworkLogEntries()).toMatchObject([
      {
        event: 'arkFeeFetch',
        source: 'native',
        status: 'success',
        url: SERVER.esploraUrl
      }
    ])
  })

  it('logs failed call, rejects with same error', async () => {
    const error = new Error('server down')
    await openWallet(
      'log3',
      buildFakeWallet({
        startExitForEntireWallet: jest.fn().mockRejectedValue(error)
      })
    )
    resetNetworkLog()
    await expect(provider.startExit('log3')).rejects.toBe(error)
    expect(getNetworkLogEntries()).toMatchObject([
      { error: 'server down', event: 'arkExit', status: 'failed' }
    ])
  })

  it('forwards bark warnings and errors to the dev console', () => {
    const [logger, maxLevel] = barkLoggerInstall
    expect(maxLevel).toBe(LogLevel.Warn)
    useDevConsoleStore.getState().clearEntries()
    useDevConsoleStore.getState().setEnabled(true)
    try {
      logger.log(LogLevel.Error, 'bark::round', 'round 7 failed')
      expect(useDevConsoleStore.getState().entries).toStrictEqual([
        expect.objectContaining({
          level: 'error',
          message: 'bark::round: round 7 failed',
          scope: 'bark'
        })
      ])
    } finally {
      useDevConsoleStore.getState().setEnabled(false)
      useDevConsoleStore.getState().clearEntries()
    }
  })

  it('createWallet starts the daemon so live notifications work', async () => {
    Wallet.open.mockResolvedValue(buildFakeWallet())
    await provider.createWallet({
      accountId: 'create1',
      datadir: '/tmp/create1',
      mnemonic: mnemonicFor('create1'),
      server: SERVER
    })
    expect(Wallet.open).toHaveBeenCalledWith(
      expect.anything(),
      mnemonicFor('create1'),
      expect.anything(),
      expect.objectContaining({ runDaemon: true })
    )
  })

  describe('recovery from seed', () => {
    function openRecovered(accountId: string, wallet: FakeWallet) {
      const onRecoveryIssue = jest.fn()
      Wallet.open.mockResolvedValue(wallet)
      const opened = provider.openWallet({
        accountId,
        datadir: `/tmp/${accountId}`,
        mnemonic: mnemonicFor(accountId),
        onRecoveryIssue,
        server: SERVER
      })
      return { onRecoveryIssue, opened }
    }

    it.each([
      [
        'failed',
        'could not start',
        { inner: { message: 'db locked' }, tag: 'Failed' }
      ],
      [
        'incomplete',
        'gave up on a VTXO',
        {
          inner: { report: buildRecoveryReport({ abandoned: ['v1'] }) },
          tag: 'InProgress'
        }
      ],
      [
        'incomplete',
        'found a VTXO it has no key for',
        {
          inner: { report: buildRecoveryReport({ foreign: ['v1'] }) },
          tag: 'Completed'
        }
      ]
    ])('reports %s when it %s', async (issue, _reason, status) => {
      const { onRecoveryIssue, opened } = openRecovered(
        `recovery-${_reason}`,
        buildFakeWallet({ recoveryStatus: jest.fn(() => status) })
      )
      await opened
      expect(onRecoveryIssue.mock.calls).toStrictEqual([[issue]])
    })

    it.each([
      ['did not run', { tag: 'NotRun' }],
      [
        'brought everything back',
        { inner: { report: buildRecoveryReport() }, tag: 'Completed' }
      ],
      [
        'still retries a VTXO',
        {
          inner: { report: buildRecoveryReport({ failed: ['v1'] }) },
          tag: 'InProgress'
        }
      ]
    ])('reports nothing when it %s', async (reason, status) => {
      const { onRecoveryIssue, opened } = openRecovered(
        `recovery-${reason}`,
        buildFakeWallet({ recoveryStatus: jest.fn(() => status) })
      )
      await opened
      expect(onRecoveryIssue).not.toHaveBeenCalled()
    })

    it('reports the issue even when the first sync fails', async () => {
      const { onRecoveryIssue, opened } = openRecovered(
        'recoverySyncFails',
        buildFakeWallet({
          recoveryStatus: jest.fn(() => ({
            inner: { message: 'db locked' },
            tag: 'Failed'
          })),
          sync: jest.fn().mockRejectedValue(new Error('offline'))
        })
      )
      await expect(opened).rejects.toThrow('offline')
      expect(onRecoveryIssue).toHaveBeenCalledWith('failed')
    })

    it('reports the issue even when the wallet was released while opening', async () => {
      const gate = createDeferred<FakeWallet>()
      const { onRecoveryIssue, opened } = openRecovered(
        'recoveryReleased',
        buildFakeWallet()
      )
      Wallet.open.mockReset()
      Wallet.open.mockReturnValue(gate.promise)
      await flushPromises()
      provider.releaseWallet('recoveryReleased')
      gate.resolve(
        buildFakeWallet({
          recoveryStatus: jest.fn(() => ({
            inner: { message: 'db locked' },
            tag: 'Failed'
          })),
          stopDaemonWait: jest.fn().mockResolvedValue(undefined)
        })
      )
      await expect(opened).rejects.toThrow(ARK_WALLET_RELEASED_WHILE_OPENING)
      expect(onRecoveryIssue).toHaveBeenCalledWith('failed')
    })

    it('opens the wallet when its status cannot be read', async () => {
      const { onRecoveryIssue, opened } = openRecovered(
        'recoveryUnreadable',
        buildFakeWallet({
          recoveryStatus: jest.fn(() => {
            throw new Error('native mismatch')
          })
        })
      )
      await expect(opened).resolves.toBeUndefined()
      expect(onRecoveryIssue).not.toHaveBeenCalled()
      expect(provider.isWalletOpen('recoveryUnreadable')).toBe(true)
    })

    it.each([
      ['still retries a VTXO', { failed: ['v1'] }, null],
      ['gave up on a VTXO', { abandoned: ['v1'] }, 'incomplete'],
      ['has no key for a VTXO', { foreign: ['v1'] }, 'incomplete']
    ])('is pending while it %s', async (reason, buckets, issue) => {
      const accountId = `recovery-pending-${reason}`
      await openWallet(
        accountId,
        buildFakeWallet({
          pendingRecovery: jest
            .fn()
            .mockResolvedValue(buildRecoveryReport(buckets))
        })
      )
      await expect(
        provider.fetchRecoveryState(accountId)
      ).resolves.toStrictEqual({ isPending: true, issue })
    })

    it.each([
      [
        'left no VTXO locked',
        [{ id: 'v1', state: { tag: 'Spendable' } }],
        null
      ],
      [
        'left only VTXOs locked by others',
        [{ id: 'v1', state: lockedBy(ARK_EXIT_LOCK_ID) }],
        null
      ],
      [
        'gave up on a VTXO and kept it locked',
        [{ id: 'v1', state: lockedBy('recovery') }],
        'incomplete'
      ]
    ])('is over once it %s', async (reason, vtxos, issue) => {
      const accountId = `recovery-over-${reason}`
      await openWallet(
        accountId,
        buildFakeWallet({ vtxos: jest.fn().mockResolvedValue(vtxos) })
      )
      await expect(
        provider.fetchRecoveryState(accountId)
      ).resolves.toStrictEqual({ isPending: false, issue })
    })

    it.each([
      [true, true],
      [false, undefined]
    ])(
      'skips the recovery: %s, for a new seed: %s',
      async (skips, isNewSeed) => {
        const accountId = `recovery-new-seed-${skips}`
        Wallet.open.mockResolvedValue(buildFakeWallet())
        await provider.createWallet({
          accountId,
          datadir: `/tmp/${accountId}`,
          isNewSeed,
          mnemonic: mnemonicFor(accountId),
          server: SERVER
        })
        expect(Wallet.open).toHaveBeenLastCalledWith(
          expect.anything(),
          expect.anything(),
          expect.anything(),
          expect.objectContaining({ skipRecovery: skips })
        )
      }
    )
  })

  it('openWallet refuses a second wallet on a seed another one has open', async () => {
    await openWallet('seed1', buildFakeWallet())
    Wallet.open.mockClear()
    await expect(
      provider.openWallet({
        accountId: 'seed2',
        datadir: '/tmp/seed2',
        mnemonic: `  ${mnemonicFor('seed1').toUpperCase()}  `,
        server: SERVER
      })
    ).rejects.toBeInstanceOf(ArkSeedInUseError)
    expect(Wallet.open).not.toHaveBeenCalled()
    await expect(
      provider.createWallet({
        accountId: 'seed3',
        datadir: '/tmp/seed3',
        mnemonic: mnemonicFor('seed1'),
        server: SERVER
      })
    ).rejects.toBeInstanceOf(ArkSeedInUseError)
  })

  it('openWallet lets one of two wallets on one seed open at once', async () => {
    const gate = createDeferred<FakeWallet>()
    Wallet.open.mockReturnValueOnce(gate.promise)
    const first = provider.openWallet({
      accountId: 'seedRace1',
      datadir: '/tmp/seedRace1',
      mnemonic: mnemonicFor('seedRace'),
      server: SERVER
    })
    const second = provider.openWallet({
      accountId: 'seedRace2',
      datadir: '/tmp/seedRace2',
      mnemonic: mnemonicFor('seedRace'),
      server: SERVER
    })
    await expect(second).rejects.toBeInstanceOf(ArkSeedInUseError)
    await flushPromises()
    gate.resolve(buildFakeWallet())
    await expect(first).resolves.toBeUndefined()
  })

  it('openWallet opens one seed on two Ark servers', async () => {
    await openWallet('seedServer1', buildFakeWallet())
    Wallet.open.mockResolvedValue(buildFakeWallet())
    await expect(
      provider.openWallet({
        accountId: 'seedServer2',
        datadir: '/tmp/seedServer2',
        mnemonic: mnemonicFor('seedServer1'),
        server: { ...SERVER, arkUrl: 'https://other-ark.test' }
      })
    ).resolves.toBeUndefined()
  })

  it('a released or failed open frees its seed for another wallet', async () => {
    await openWallet('seedFree1', buildFakeWallet())
    provider.releaseWallet('seedFree1')
    Wallet.open.mockRejectedValueOnce(new Error('datadir locked'))
    await expect(
      provider.openWallet({
        accountId: 'seedFree2',
        datadir: '/tmp/seedFree2',
        mnemonic: mnemonicFor('seedFree1'),
        server: SERVER
      })
    ).rejects.toThrow('datadir locked')

    const failingSync = buildFakeWallet({
      sync: jest.fn().mockRejectedValue(new Error('server down'))
    })
    Wallet.open.mockResolvedValueOnce(failingSync)
    await expect(
      provider.openWallet({
        accountId: 'seedFree3',
        datadir: '/tmp/seedFree3',
        mnemonic: mnemonicFor('seedFree1'),
        server: SERVER
      })
    ).rejects.toThrow('server down')

    Wallet.open.mockResolvedValue(buildFakeWallet())
    await expect(
      provider.openWallet({
        accountId: 'seedFree4',
        datadir: '/tmp/seedFree4',
        mnemonic: mnemonicFor('seedFree1'),
        server: SERVER
      })
    ).resolves.toBeUndefined()
  })

  it('releaseAllWallets frees every seed, even of an open it cancelled', async () => {
    const gate = createDeferred<FakeWallet>()
    Wallet.open.mockReturnValueOnce(gate.promise)
    const cancelled = provider.openWallet({
      accountId: 'seedLock1',
      datadir: '/tmp/seedLock1',
      mnemonic: mnemonicFor('seedLock'),
      server: SERVER
    })
    await flushPromises()
    const releasing = provider.releaseAllWallets()
    gate.resolve(buildFakeWallet())
    await expect(cancelled).rejects.toThrow(ARK_WALLET_RELEASED_WHILE_OPENING)
    await releasing

    Wallet.open.mockResolvedValue(buildFakeWallet())
    await expect(
      provider.openWallet({
        accountId: 'seedLock2',
        datadir: '/tmp/seedLock2',
        mnemonic: mnemonicFor('seedLock'),
        server: SERVER
      })
    ).resolves.toBeUndefined()
  })

  it('openWallet cancels self-signed refreshes still waiting for their round', async () => {
    const wallet = buildFakeWallet({
      pendingRoundStates: jest.fn().mockResolvedValue([
        { id: 1, ongoing: false, state: RoundFlowKind.Pending },
        { id: 2, ongoing: false, state: RoundFlowKind.DelegatedPending },
        { id: 3, ongoing: true, state: RoundFlowKind.Ongoing },
        { id: 4, ongoing: false, state: RoundFlowKind.AwaitingConfirmations },
        { id: 5, ongoing: false, state: RoundFlowKind.Pending }
      ])
    })
    await openWallet('roundCancel1', wallet)
    expect(wallet.cancelPendingRound.mock.calls).toStrictEqual([[1], [5]])
  })

  it('openWallet still opens and logs when waiting rounds cannot be cancelled', async () => {
    useDevConsoleStore.getState().clearEntries()
    useDevConsoleStore.getState().setEnabled(true)
    try {
      const wallet = buildFakeWallet({
        cancelPendingRound: jest.fn().mockRejectedValue(new Error('locked')),
        pendingRoundStates: jest
          .fn()
          .mockResolvedValue([
            { id: 1, ongoing: false, state: RoundFlowKind.Pending }
          ])
      })
      await openWallet('roundCancel2', wallet)
      expect(wallet.sync).toHaveBeenCalledTimes(1)

      const unreadable = buildFakeWallet({
        pendingRoundStates: jest.fn().mockRejectedValue(new Error('db busy'))
      })
      await openWallet('roundCancel3', unreadable)
      expect(unreadable.sync).toHaveBeenCalledTimes(1)
      await expect(provider.syncWallet('roundCancel3')).resolves.toBeUndefined()

      expect(
        useDevConsoleStore
          .getState()
          .entries.filter(({ scope }) => scope === 'ark')
          .map(({ level, message }) => ({ level, message }))
      ).toStrictEqual([
        {
          level: 'warn',
          message: expect.stringContaining('locked')
        },
        {
          level: 'warn',
          message: expect.stringContaining('db busy')
        }
      ])
    } finally {
      useDevConsoleStore.getState().setEnabled(false)
      useDevConsoleStore.getState().clearEntries()
    }
  })

  it('wakeWallets wakes the daemon of every open wallet, not released ones', async () => {
    await provider.releaseAllWallets()
    const failing = buildFakeWallet({
      wakeDaemon: jest.fn().mockRejectedValue(new Error('no server'))
    })
    const healthy = buildFakeWallet({
      wakeDaemon: jest.fn().mockResolvedValue(undefined)
    })
    const released = buildFakeWallet({
      wakeDaemon: jest.fn().mockResolvedValue(undefined)
    })
    await openWallet('wake1', failing)
    await openWallet('wake2', healthy)
    await openWallet('wake3', released)
    provider.releaseWallet('wake3')

    await expect(provider.wakeWallets()).resolves.toBeUndefined()
    expect(failing.wakeDaemon).toHaveBeenCalledTimes(1)
    expect(healthy.wakeDaemon).toHaveBeenCalledTimes(1)
    expect(released.wakeDaemon).not.toHaveBeenCalled()
  })

  it('isWalletOpen reports only wallets still open', async () => {
    await openWallet('isOpen1', buildFakeWallet())
    expect(provider.isWalletOpen('isOpen1')).toBe(true)

    provider.releaseWallet('isOpen1')
    expect(provider.isWalletOpen('isOpen1')).toBe(false)
    expect(provider.isWalletOpen('neverOpened')).toBe(false)
  })

  it('fetchBalance converts bigint fields to numbers', async () => {
    const wallet = buildFakeWallet({
      balance: jest.fn().mockResolvedValue({
        claimableLightningReceiveSats: 1n,
        needsRefreshSats: 6n,
        pendingArkoorSendSats: 7n,
        pendingBoardSats: 2n,
        pendingExitSats: 3n,
        pendingInRoundSats: 4n,
        pendingLightningSendSats: 5n,
        pendingOffboardSats: 8n,
        spendableSats: 21_000_000n
      })
    })
    await openWallet('bal1', wallet)
    await expect(provider.fetchBalance('bal1')).resolves.toStrictEqual({
      claimableLightningReceiveSats: 1,
      needsRefreshSats: 6,
      pendingArkoorSendSats: 7,
      pendingBoardSats: 2,
      pendingExitSats: 3,
      pendingInRoundSats: 4,
      pendingLightningSendSats: 5,
      pendingOffboardSats: 8,
      spendableSats: 21_000_000
    })
  })

  async function openWalletWithOnchainFeeRate(
    accountId: string,
    regularSatPerKwu: bigint
  ): Promise<void> {
    OnchainWallet.default_.mockResolvedValueOnce({
      balance: jest.fn(),
      feeRates: jest.fn().mockResolvedValue({
        fastSatPerKwu: regularSatPerKwu * 2n,
        regularSatPerKwu,
        slowSatPerKwu: regularSatPerKwu / 2n
      }),
      newAddress: jest.fn(),
      sync: jest.fn()
    })
    await openWallet(accountId, buildFakeWallet())
  }

  it('fetchOnchainFeeRate converts sat/kwu to sat/vB rounding up', async () => {
    await openWalletWithOnchainFeeRate('onchainFee1', 1001n)
    await expect(provider.fetchOnchainFeeRate('onchainFee1')).resolves.toBe(5)
  })

  it('fetchOnchainFeeRate never goes below 1 sat/vB', async () => {
    await openWalletWithOnchainFeeRate('onchainFee2', 100n)
    await expect(provider.fetchOnchainFeeRate('onchainFee2')).resolves.toBe(1)
  })

  it('startExit exits the entire wallet only when ids are omitted', async () => {
    const wallet = buildFakeWallet({
      startExitForEntireWallet: jest.fn().mockResolvedValue(undefined),
      startExitForVtxos: jest.fn().mockResolvedValue(undefined)
    })
    await openWallet('exit1', wallet)

    await provider.startExit('exit1')
    expect(wallet.startExitForEntireWallet).toHaveBeenCalledTimes(1)
    expect(wallet.startExitForVtxos).not.toHaveBeenCalled()

    await provider.startExit('exit1', ['vtxo-1'])
    expect(wallet.startExitForVtxos).toHaveBeenCalledWith(['vtxo-1'])

    await expect(provider.startExit('exit1', [])).rejects.toThrow(
      'No VTXOs selected for exit'
    )
    expect(wallet.startExitForEntireWallet).toHaveBeenCalledTimes(1)
  })

  it('startExit locks the exiting vtxos that nothing else holds', async () => {
    const wallet = buildFakeWallet({
      listAllExits: jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValue([
          buildFakeExit('exiting', 'Start'),
          buildFakeExit('paying', 'Start')
        ]),
      startExitForVtxos: jest.fn().mockResolvedValue(undefined),
      vtxos: jest.fn().mockResolvedValue([
        buildFakeVtxo('exiting', 100n, 10),
        buildFakeVtxo('free', 200n, 10),
        {
          ...buildFakeVtxo('paying', 300n, 10),
          state: lockedBy('lightning-send')
        }
      ])
    })
    await openWallet('exitlock1', wallet)

    await provider.startExit('exitlock1', ['exiting', 'paying'])

    expect(wallet.lockVtxos.mock.calls).toStrictEqual([
      [['exiting'], EXIT_LOCK]
    ])
    expect(wallet.unlockVtxos).not.toHaveBeenCalled()
  })

  it('startExit locks the vtxos already exiting when a later one fails', async () => {
    const wallet = buildFakeWallet({
      listAllExits: jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValue([buildFakeExit('started', 'Start')]),
      startExitForVtxos: jest.fn().mockRejectedValue(new Error('dust limit')),
      vtxos: jest
        .fn()
        .mockResolvedValue([
          buildFakeVtxo('started', 1000n, 10),
          buildFakeVtxo('dust', 1n, 10)
        ])
    })
    await openWallet('exitlock2', wallet)

    await expect(
      provider.startExit('exitlock2', ['started', 'dust'])
    ).rejects.toThrow('dust limit')

    expect(wallet.lockVtxos.mock.calls).toStrictEqual([
      [['started'], EXIT_LOCK]
    ])
  })

  it('startExit succeeds when the vtxos cannot be locked', async () => {
    const wallet = buildFakeWallet({
      listAllExits: jest
        .fn()
        .mockResolvedValue([buildFakeExit('exiting', 'Start')]),
      lockVtxos: jest.fn().mockRejectedValue(new Error('held')),
      startExitForEntireWallet: jest.fn().mockResolvedValue(undefined),
      vtxos: jest.fn().mockResolvedValue([buildFakeVtxo('exiting', 100n, 10)])
    })
    await openWallet('exitlock3', wallet)

    await expect(provider.startExit('exitlock3')).resolves.toBeUndefined()
  })

  it('locks the vtxos of a running exit before the first sync', async () => {
    const wallet = buildFakeWallet({
      listAllExits: jest
        .fn()
        .mockResolvedValue([buildFakeExit('exiting', 'Processing')]),
      vtxos: jest.fn().mockResolvedValue([buildFakeVtxo('exiting', 100n, 10)])
    })
    await openWallet('exitlock4', wallet)

    expect(wallet.lockVtxos).toHaveBeenCalledWith(['exiting'], EXIT_LOCK)
    expect(wallet.lockVtxos.mock.invocationCallOrder[0]).toBeLessThan(
      wallet.sync.mock.invocationCallOrder[0]
    )
  })

  it('releases its own locks when an exit ended without taking the vtxo', async () => {
    const wallet = buildFakeWallet({
      listAllExits: jest
        .fn()
        .mockResolvedValue([
          buildFakeExit('swept', 'VtxoSwept'),
          buildFakeExit('canceled', 'Canceled'),
          buildFakeExit('running', 'Processing'),
          buildFakeExit('foreign', 'Canceled')
        ]),
      vtxos: jest.fn().mockResolvedValue([
        {
          ...buildFakeVtxo('swept', 100n, 10),
          state: lockedBy(ARK_EXIT_LOCK_ID)
        },
        {
          ...buildFakeVtxo('canceled', 100n, 10),
          state: lockedBy(ARK_EXIT_LOCK_ID)
        },
        {
          ...buildFakeVtxo('running', 100n, 10),
          state: lockedBy(ARK_EXIT_LOCK_ID)
        },
        {
          ...buildFakeVtxo('foreign', 100n, 10),
          state: lockedBy('lightning-send')
        }
      ])
    })
    await openWallet('exitlock5', wallet)

    expect(wallet.unlockVtxos.mock.calls).toStrictEqual([
      [['swept'], EXIT_LOCK],
      [['canceled'], EXIT_LOCK]
    ])
    expect(wallet.lockVtxos).not.toHaveBeenCalled()
  })

  it('opens the wallet when the exit locks cannot be read', async () => {
    const wallet = buildFakeWallet({
      listAllExits: jest.fn().mockRejectedValue(new Error('db'))
    })

    await expect(openWallet('exitlock6', wallet)).resolves.toBeUndefined()
    expect(wallet.sync).toHaveBeenCalledTimes(1)
  })

  it('fetchMovements maps native movements including bigint amounts', async () => {
    const wallet = buildFakeWallet({
      history: jest.fn().mockResolvedValue([
        {
          completedAt: undefined,
          createdAt: '2026-01-01T00:00:00.000Z',
          effectiveBalanceSats: -1500n,
          exitedVtxoIds: [],
          id: 7,
          inputVtxoIds: ['vtxo1'],
          intendedBalanceSats: -1400n,
          metadataJson: '{}',
          offchainFeeSats: 100n,
          outputVtxoIds: ['vtxo2'],
          receivedOnAddresses: [],
          sentToAddresses: ['ark1dest'],
          status: 'successful',
          subsystemKind: 'arkoor',
          subsystemName: 'bark.send',
          updatedAt: '2026-01-01T00:01:00.000Z'
        }
      ])
    })
    await openWallet('mov1', wallet)
    const movements = await provider.fetchMovements('mov1')
    expect(movements).toHaveLength(1)
    expect(movements[0]).toMatchObject({
      completedAt: null,
      effectiveBalanceSats: -1500,
      id: 7,
      intendedBalanceSats: -1400,
      offchainFeeSats: 100
    })
  })

  it('estimateArkoorFee maps the native fee estimate', async () => {
    const wallet = buildFakeWallet({
      estimateArkoorPaymentFee: jest.fn().mockResolvedValue({
        feeSats: 12n,
        grossAmountSats: 1012n,
        netAmountSats: 1000n,
        vtxosSpent: ['vtxo1']
      })
    })
    await openWallet('fee1', wallet)
    await expect(
      provider.estimateArkoorFee('fee1', 1000)
    ).resolves.toStrictEqual({
      feeSats: 12,
      grossAmountSats: 1012,
      netAmountSats: 1000,
      vtxoIdsSpent: ['vtxo1']
    })
    expect(wallet.estimateArkoorPaymentFee).toHaveBeenCalledWith(1000n)
  })

  it('boardFundingAddress maps the native funding info and dates its cosign session', async () => {
    const wallet = buildFakeWallet({
      boardFundingAddress: jest.fn().mockResolvedValue(BOARD_FUNDING),
      boardPsbt: jest.fn(),
      legacyBoardFundingAddress: jest.fn()
    })
    await openWallet('boardaddr1', wallet)
    const now = jest.spyOn(Date, 'now').mockReturnValue(BOARD_SESSION_OPENED_AT)
    try {
      await expect(
        provider.boardFundingAddress('boardaddr1')
      ).resolves.toStrictEqual(APP_BOARD_FUNDING)
    } finally {
      now.mockRestore()
    }
  })

  it('boardFundingAddress errors when the native method is missing', async () => {
    const wallet = buildFakeWallet()
    await openWallet('boardaddr-missing', wallet)
    await expect(
      provider.boardFundingAddress('boardaddr-missing')
    ).rejects.toThrow(ARK_BOARD_PAYJOIN_NATIVE_MISSING)
  })

  it('boardFundingAddress errors on a native build older than bark 0.9', async () => {
    const wallet = buildFakeWallet({
      boardFundingAddress: jest.fn(),
      boardPsbt: jest.fn()
    })
    await openWallet('boardaddr-old', wallet)
    await expect(provider.boardFundingAddress('boardaddr-old')).rejects.toThrow(
      ARK_BOARD_PAYJOIN_NATIVE_MISSING
    )
    expect(wallet.boardFundingAddress).not.toHaveBeenCalled()
  })

  it('boardPsbt passes the funding info and cosign session through unchanged', async () => {
    const wallet = buildFakeWallet({
      boardFundingAddress: jest.fn(),
      boardPsbt: jest.fn().mockResolvedValue({
        amountSats: 50_000n,
        txid: 'txid-board-psbt',
        vtxoId: 'vtxo-board'
      }),
      legacyBoardFundingAddress: jest.fn()
    })
    await openWallet('boardpsbt1', wallet)
    await expect(
      provider.boardPsbt('boardpsbt1', 'psbt-base64', APP_BOARD_FUNDING)
    ).resolves.toStrictEqual({
      amountSats: 50_000,
      txid: 'txid-board-psbt',
      vtxoId: 'vtxo-board'
    })
    expect(wallet.boardPsbt).toHaveBeenCalledWith('psbt-base64', BOARD_FUNDING)
    expect(wallet.legacyBoardFundingAddress).not.toHaveBeenCalled()
  })

  it('boardPsbt passes funding made before the cosign session existed without one', async () => {
    const wallet = buildFakeWallet({
      boardFundingAddress: jest.fn(),
      boardPsbt: jest.fn().mockResolvedValue({
        amountSats: 50_000n,
        txid: 'txid-board-sessionless',
        vtxoId: 'vtxo-board'
      }),
      legacyBoardFundingAddress: jest.fn()
    })
    await openWallet('boardpsbt-sessionless', wallet)
    await provider.boardPsbt(
      'boardpsbt-sessionless',
      'psbt-base64',
      LEGACY_BOARD_FUNDING
    )
    expect(wallet.boardPsbt).toHaveBeenCalledWith(
      'psbt-base64',
      LEGACY_BOARD_FUNDING
    )
  })

  it('boardPsbt rebuilds funding info saved with a keypair index', async () => {
    const wallet = buildFakeWallet({
      boardFundingAddress: jest.fn(),
      boardPsbt: jest.fn().mockResolvedValue({
        amountSats: 50_000n,
        txid: 'txid-board-legacy',
        vtxoId: 'vtxo-board'
      }),
      legacyBoardFundingAddress: jest
        .fn()
        .mockResolvedValue(LEGACY_BOARD_FUNDING)
    })
    await openWallet('boardpsbt-legacy', wallet)
    await provider.boardPsbt('boardpsbt-legacy', 'psbt-base64', {
      address: LEGACY_BOARD_FUNDING.address,
      expiryHeight: LEGACY_BOARD_FUNDING.expiryHeight,
      keypairIndex: 3
    })
    expect(wallet.legacyBoardFundingAddress).toHaveBeenCalledWith(
      3,
      LEGACY_BOARD_FUNDING.expiryHeight
    )
    expect(wallet.boardPsbt).toHaveBeenCalledWith(
      'psbt-base64',
      LEGACY_BOARD_FUNDING
    )
  })

  it('boardPsbt refuses a keypair index that rebuilds to another address', async () => {
    const wallet = buildFakeWallet({
      boardFundingAddress: jest.fn(),
      boardPsbt: jest.fn(),
      legacyBoardFundingAddress: jest
        .fn()
        .mockResolvedValue({ ...LEGACY_BOARD_FUNDING, address: 'bc1pother' })
    })
    await openWallet('boardpsbt-mismatch', wallet)
    await expect(
      provider.boardPsbt('boardpsbt-mismatch', 'psbt-base64', {
        address: LEGACY_BOARD_FUNDING.address,
        expiryHeight: LEGACY_BOARD_FUNDING.expiryHeight,
        keypairIndex: 3
      })
    ).rejects.toThrow(ARK_LEGACY_BOARD_FUNDING_MISMATCH)
    expect(wallet.boardPsbt).not.toHaveBeenCalled()
  })

  it('listAllVtxos flags spendable vtxos from the spendable set', async () => {
    const vtxoA = buildFakeVtxo('a', 100n, 10)
    const vtxoB = buildFakeVtxo('b', 200n, 20)
    const wallet = buildFakeWallet({
      allVtxos: jest.fn().mockResolvedValue([vtxoA, vtxoB]),
      spendableVtxos: jest.fn().mockResolvedValue([vtxoA])
    })
    await openWallet('vtxo1', wallet)
    const vtxos = await provider.listAllVtxos('vtxo1')
    expect(vtxos.map((v) => [v.id, v.spendable, v.amountSats])).toStrictEqual([
      ['a', true, 100],
      ['b', false, 200]
    ])
  })

  it('listAllVtxos keeps exiting and round-queued vtxos out of selection', async () => {
    const free = buildFakeVtxo('free', 100n, 10)
    const exiting = buildFakeVtxo('exiting', 200n, 20)
    const locked = buildFakeVtxo('locked', 300n, 30)
    const queued = buildFakeVtxo('queued', 350n, 35)
    const canceled = buildFakeVtxo('canceled', 400n, 40)
    const wallet = buildFakeWallet({
      allVtxos: jest
        .fn()
        .mockResolvedValue([free, exiting, locked, queued, canceled]),
      getExitVtxos: jest.fn().mockResolvedValue([
        { state: { tag: 'Processing' }, vtxoId: 'exiting' },
        { state: { tag: 'Canceled' }, vtxoId: 'canceled' }
      ]),
      history: jest.fn().mockResolvedValue([
        {
          effectiveBalanceSats: 0n,
          exitedVtxoIds: [],
          id: 7,
          inputVtxoIds: ['queued'],
          intendedBalanceSats: 0n,
          offchainFeeSats: 0n,
          outputVtxoIds: [],
          receivedOnAddresses: [],
          sentToAddresses: [],
          status: 'pending',
          subsystemKind: 'round',
          subsystemName: 'bark.refresh'
        }
      ]),
      spendableVtxos: jest
        .fn()
        .mockResolvedValue([free, exiting, queued, canceled])
    })
    await openWallet('busy1', wallet)
    const vtxos = await provider.listAllVtxos('busy1')
    expect(vtxos.map((v) => [v.id, v.spendable])).toStrictEqual([
      ['free', true],
      ['exiting', false],
      ['locked', false],
      ['queued', false],
      ['canceled', true]
    ])
  })

  it('fetchBalance moves exiting vtxo sats from spendable to pending exit', async () => {
    const wallet = buildFakeWallet({
      balance: jest.fn().mockResolvedValue({
        claimableLightningReceiveSats: 0n,
        needsRefreshSats: 0n,
        pendingArkoorSendSats: 0n,
        pendingBoardSats: 0n,
        pendingExitSats: 0n,
        pendingInRoundSats: 0n,
        pendingLightningSendSats: 0n,
        pendingOffboardSats: 0n,
        spendableSats: 27_000n
      }),
      getExitVtxos: jest
        .fn()
        .mockResolvedValue([
          { state: { tag: 'Processing' }, vtxoId: 'exiting' }
        ]),
      spendableVtxos: jest
        .fn()
        .mockResolvedValue([
          buildFakeVtxo('free', 25_000n, 10),
          buildFakeVtxo('exiting', 2000n, 20)
        ])
    })
    await openWallet('busy2', wallet)
    await expect(provider.fetchBalance('busy2')).resolves.toMatchObject({
      pendingExitSats: 2000,
      spendableSats: 25_000
    })
  })

  it('fetchBalance counts the vtxos it locked for an exit as pending exit', async () => {
    const wallet = buildFakeWallet({
      balance: jest.fn().mockResolvedValue({
        claimableLightningReceiveSats: 0n,
        needsRefreshSats: 0n,
        pendingArkoorSendSats: 0n,
        pendingBoardSats: 0n,
        pendingExitSats: 500n,
        pendingInRoundSats: 0n,
        pendingLightningSendSats: 700n,
        pendingOffboardSats: 0n,
        spendableSats: 25_000n
      }),
      vtxos: jest.fn().mockResolvedValue([
        buildFakeVtxo('free', 25_000n, 10),
        {
          ...buildFakeVtxo('exiting', 2000n, 20),
          state: lockedBy(ARK_EXIT_LOCK_ID)
        },
        {
          ...buildFakeVtxo('paying', 700n, 20),
          state: lockedBy('lightning-send')
        }
      ])
    })
    await openWallet('exitlock7', wallet)
    await expect(provider.fetchBalance('exitlock7')).resolves.toMatchObject({
      pendingExitSats: 2500,
      pendingLightningSendSats: 700,
      spendableSats: 25_000
    })
  })

  it('fetchBalance takes a queued refresh of a too-deep vtxo from needs-refresh', async () => {
    const wallet = buildFakeWallet({
      arkInfo: jest.fn().mockResolvedValue({ maxVtxoExitDepth: 10 }),
      balance: jest.fn().mockResolvedValue({
        claimableLightningReceiveSats: 0n,
        needsRefreshSats: 5000n,
        pendingArkoorSendSats: 0n,
        pendingBoardSats: 0n,
        pendingExitSats: 0n,
        pendingInRoundSats: 0n,
        pendingLightningSendSats: 0n,
        pendingOffboardSats: 0n,
        spendableSats: 10_000n
      }),
      history: jest.fn().mockResolvedValue([
        {
          inputVtxoIds: ['deep'],
          status: 'pending',
          subsystemKind: 'round',
          subsystemName: 'bark.refresh'
        }
      ]),
      spendableVtxos: jest.fn().mockResolvedValue([
        { ...buildFakeVtxo('free', 10_000n, 500), exitDepth: 1 },
        { ...buildFakeVtxo('deep', 5000n, 500), exitDepth: 10 }
      ])
    })
    await openWallet('busy3', wallet)
    await expect(provider.fetchBalance('busy3')).resolves.toMatchObject({
      needsRefreshSats: 0,
      pendingInRoundSats: 5000,
      spendableSats: 10_000
    })
  })

  it('fetchBalance skips the refresh thresholds when no vtxo is busy', async () => {
    const wallet = buildFakeWallet({
      balance: jest.fn().mockResolvedValue({
        claimableLightningReceiveSats: 0n,
        needsRefreshSats: 0n,
        pendingArkoorSendSats: 0n,
        pendingBoardSats: 0n,
        pendingExitSats: 0n,
        pendingInRoundSats: 0n,
        pendingLightningSendSats: 0n,
        pendingOffboardSats: 0n,
        spendableSats: 1000n
      }),
      spendableVtxos: jest
        .fn()
        .mockResolvedValue([buildFakeVtxo('free', 1000n, 10)])
    })
    await openWallet('busy4', wallet)
    await expect(provider.fetchBalance('busy4')).resolves.toMatchObject({
      spendableSats: 1000
    })
    expect(wallet.arkInfo).not.toHaveBeenCalled()
  })

  it('fetchVtxoState returns the state tag of the VTXO', async () => {
    const wallet = buildFakeWallet({
      getVtxoById: jest.fn().mockResolvedValue({
        ...buildFakeVtxo('board', 100n, 10),
        state: { tag: 'Locked' }
      })
    })
    await openWallet('vtxostate1', wallet)
    await expect(provider.fetchVtxoState('vtxostate1', 'board')).resolves.toBe(
      'Locked'
    )
    expect(wallet.getVtxoById).toHaveBeenCalledWith('board')
  })

  it('payBolt11 returns the preimage and given amount for a Paid status', async () => {
    const wallet = buildFakeWallet({
      payLightningInvoice: jest.fn().mockResolvedValue({
        inner: { paymentHash: 'hash', preimage: 'preimage1' },
        tag: 'Paid'
      })
    })
    await openWallet('pay1', wallet)
    await expect(
      provider.payBolt11('pay1', 'lnbc1invoice', 400)
    ).resolves.toStrictEqual({
      amountSats: 400,
      htlcVtxoCount: 0,
      invoice: 'lnbc1invoice',
      preimage: 'preimage1'
    })
  })

  it('payBolt11 maps an InProgress status from the native send', async () => {
    const wallet = buildFakeWallet({
      payLightningInvoice: jest.fn().mockResolvedValue({
        inner: {
          send: { amountSats: 700n, htlcVtxoCount: 2, invoice: 'lnbc1x' }
        },
        tag: 'InProgress'
      })
    })
    await openWallet('pay2', wallet)
    await expect(
      provider.payBolt11('pay2', 'lnbc1x', 700)
    ).resolves.toStrictEqual({
      amountSats: 700,
      htlcVtxoCount: 2,
      invoice: 'lnbc1x'
    })
  })

  it('payBolt11 falls back to 0 for an amountless send with an undecodable invoice', async () => {
    const wallet = buildFakeWallet({
      payLightningInvoice: jest.fn().mockResolvedValue({
        inner: { paymentHash: 'hash', preimage: 'preimage2' },
        tag: 'Paid'
      })
    })
    await openWallet('pay3', wallet)
    const result = await provider.payBolt11('pay3', 'not-an-invoice')
    expect(result.amountSats).toBe(0)
    expect(result.preimage).toBe('preimage2')
  })

  it('a failed initial sync evicts the wallet so the next open retries', async () => {
    const failing = buildFakeWallet({
      sync: jest.fn().mockRejectedValue(new Error('network down'))
    })
    Wallet.open.mockResolvedValueOnce(failing)
    await expect(
      provider.openWallet({
        accountId: 'retry1',
        datadir: '/tmp/retry1',
        mnemonic: mnemonicFor('retry1'),
        server: SERVER
      })
    ).rejects.toThrow('network down')

    const healthy = buildFakeWallet()
    Wallet.open.mockResolvedValueOnce(healthy)
    await expect(
      provider.openWallet({
        accountId: 'retry1',
        datadir: '/tmp/retry1',
        mnemonic: mnemonicFor('retry1'),
        server: SERVER
      })
    ).resolves.toBeUndefined()
    expect(Wallet.open).toHaveBeenCalledTimes(2)
    expect(healthy.sync).toHaveBeenCalledTimes(1)
  })

  it('makes a second caller wait while the first open still syncs', async () => {
    const syncGate = createDeferred<undefined>()
    const failing = buildFakeWallet({
      sync: jest.fn().mockReturnValueOnce(syncGate.promise)
    })
    Wallet.open.mockResolvedValueOnce(failing)
    const args = {
      accountId: 'concurrent1',
      datadir: '/tmp/concurrent1',
      mnemonic: mnemonicFor('concurrent1'),
      server: SERVER
    }
    const first = provider.openWallet(args)
    await Promise.resolve()
    await Promise.resolve()
    const second = provider.openWallet(args)

    syncGate.reject(new Error('network down'))

    await expect(first).rejects.toThrow('network down')
    await expect(second).rejects.toThrow('network down')
  })

  it('stops and destroys a wallet whose open finished after it was released', async () => {
    const openGate = createDeferred<FakeWallet>()
    const wallet = buildFakeWallet({
      stopDaemonWait: jest.fn().mockResolvedValue(undefined)
    })
    Wallet.open.mockReturnValueOnce(openGate.promise)
    const opening = provider.openWallet({
      accountId: 'released1',
      datadir: '/tmp/released1',
      mnemonic: mnemonicFor('released1'),
      server: SERVER
    })
    await flushPromises()
    expect(Wallet.open).toHaveBeenCalledTimes(1)

    provider.releaseWallet('released1')
    openGate.resolve(wallet)

    await expect(opening).rejects.toThrow('released while it was opening')
    expect(wallet.stopDaemonWait).toHaveBeenCalledTimes(1)
    await expect(provider.fetchBalance('released1')).rejects.toThrow(
      'not opened'
    )
  })

  it('skips the native open of a wallet released before it got there', async () => {
    const opening = provider.openWallet({
      accountId: 'releasedEarly1',
      datadir: '/tmp/releasedEarly1',
      mnemonic: mnemonicFor('releasedEarly1'),
      server: SERVER
    })

    provider.releaseWallet('releasedEarly1')

    await expect(opening).rejects.toThrow('released while it was opening')
    expect(Wallet.open).not.toHaveBeenCalled()
  })

  it('releaseAllWallets stops every daemon before releasing the wallets', async () => {
    const calls: string[] = []
    const first = buildFakeWallet({
      stopDaemonWait: jest.fn(() => {
        calls.push('stop first')
        return Promise.resolve()
      })
    })
    const second = buildFakeWallet({
      stopDaemonWait: jest.fn().mockRejectedValue(new Error('not running'))
    })
    await openWallet('releaseAll1', first)
    await openWallet('releaseAll2', second)

    await provider.releaseAllWallets()

    expect(calls).toStrictEqual(['stop first'])
    expect(second.stopDaemonWait).toHaveBeenCalledTimes(1)
    await expect(provider.fetchBalance('releaseAll1')).rejects.toThrow(
      'not opened'
    )
    await expect(provider.fetchBalance('releaseAll2')).rejects.toThrow(
      'not opened'
    )
  })

  it('releaseAllWallets gives up on a daemon that never stops', async () => {
    jest.useFakeTimers()
    try {
      const stuck = buildFakeWallet({
        stopDaemonWait: jest.fn(() => new Promise<void>(() => {}))
      })
      await openWallet('releaseStuck1', stuck)

      const releasing = provider.releaseAllWallets()
      await jest.advanceTimersByTimeAsync(ARK_DAEMON_STOP_TIMEOUT_MS)

      await expect(releasing).resolves.toBeUndefined()
      await expect(provider.fetchBalance('releaseStuck1')).rejects.toThrow(
        'not opened'
      )
    } finally {
      jest.useRealTimers()
    }
  })

  it('releaseAllWallets makes a reopen wait for the daemon and open anew', async () => {
    const stopGate = createDeferred<undefined>()
    const stopping = buildFakeWallet({
      stopDaemonWait: jest.fn().mockReturnValue(stopGate.promise)
    })
    await openWallet('releaseSlow1', stopping)

    const releasing = provider.releaseAllWallets()
    const reopened = buildFakeWallet()
    Wallet.open.mockResolvedValue(reopened)
    const reopening = provider.openWallet({
      accountId: 'releaseSlow1',
      datadir: '/tmp/releaseSlow1',
      mnemonic: mnemonicFor('releaseSlow1'),
      server: SERVER
    })
    await Promise.resolve()
    expect(Wallet.open).toHaveBeenCalledTimes(1)

    stopGate.resolve(undefined)
    await releasing
    await reopening

    expect(Wallet.open).toHaveBeenCalledTimes(2)
    expect(reopened.sync).toHaveBeenCalledTimes(1)
    await expect(provider.syncWallet('releaseSlow1')).resolves.toBeUndefined()
    expect(stopping.sync).toHaveBeenCalledTimes(1)
  })

  it('releaseAllWallets waits for an open it cancelled to stop its daemon', async () => {
    const openGate = createDeferred<FakeWallet>()
    const late = buildFakeWallet({
      stopDaemonWait: jest.fn().mockResolvedValue(undefined)
    })
    Wallet.open.mockReturnValueOnce(openGate.promise)
    const opening = provider.openWallet({
      accountId: 'releaseOpening1',
      datadir: '/tmp/releaseOpening1',
      mnemonic: mnemonicFor('releaseOpening1'),
      server: SERVER
    })
    await flushPromises()

    const released = jest.fn()
    const releasing = provider.releaseAllWallets().then(released)
    await flushPromises()
    expect(released).not.toHaveBeenCalled()

    openGate.resolve(late)
    await releasing

    await expect(opening).rejects.toThrow('released while it was opening')
    expect(late.stopDaemonWait).toHaveBeenCalledTimes(1)
    await expect(provider.fetchBalance('releaseOpening1')).rejects.toThrow(
      'not opened'
    )
  })

  it('releaseAllWallets makes the next open start anew, not join a cancelled one', async () => {
    const openGate = createDeferred<FakeWallet>()
    Wallet.open.mockReturnValueOnce(openGate.promise)
    const cancelled = provider.openWallet({
      accountId: 'releaseJoin1',
      datadir: '/tmp/releaseJoin1',
      mnemonic: mnemonicFor('releaseJoin1'),
      server: SERVER
    })
    await flushPromises()

    const releasing = provider.releaseAllWallets()
    const reopened = buildFakeWallet()
    Wallet.open.mockResolvedValue(reopened)
    const reopening = provider.openWallet({
      accountId: 'releaseJoin1',
      datadir: '/tmp/releaseJoin1',
      mnemonic: mnemonicFor('releaseJoin1'),
      server: SERVER
    })
    await flushPromises()
    expect(Wallet.open).toHaveBeenCalledTimes(1)

    openGate.resolve(buildFakeWallet())
    await releasing

    await expect(cancelled).rejects.toThrow('released while it was opening')
    await expect(reopening).resolves.toBeUndefined()
    expect(Wallet.open).toHaveBeenCalledTimes(2)
    await expect(provider.syncWallet('releaseJoin1')).resolves.toBeUndefined()
    expect(reopened.sync).toHaveBeenCalledTimes(2)
  })

  it('releaseAllWallets cancels an open still waiting on an earlier release', async () => {
    const stopGate = createDeferred<undefined>()
    const stopping = buildFakeWallet({
      stopDaemonWait: jest.fn().mockReturnValue(stopGate.promise)
    })
    await openWallet('releaseTwice1', stopping)

    const firstRelease = provider.releaseAllWallets()
    const waiting = provider.openWallet({
      accountId: 'releaseTwice1',
      datadir: '/tmp/releaseTwice1',
      mnemonic: mnemonicFor('releaseTwice1'),
      server: SERVER
    })
    const secondRelease = provider.releaseAllWallets()
    stopGate.resolve(undefined)
    await Promise.all([firstRelease, secondRelease])

    await expect(waiting).rejects.toThrow('released while it was opening')
    expect(Wallet.open).toHaveBeenCalledTimes(1)
  })

  it('releaseAllWallets cancels a wallet still being created', async () => {
    const openGate = createDeferred<FakeWallet>()
    const created = buildFakeWallet({
      stopDaemonWait: jest.fn().mockResolvedValue(undefined)
    })
    Wallet.open.mockReturnValueOnce(openGate.promise)
    const creating = provider.createWallet({
      accountId: 'releaseCreating1',
      datadir: '/tmp/releaseCreating1',
      mnemonic: mnemonicFor('releaseCreating1'),
      server: SERVER
    })
    await flushPromises()

    const releasing = provider.releaseAllWallets()
    openGate.resolve(created)
    await releasing

    await expect(creating).rejects.toThrow('released while it was opening')
    expect(created.stopDaemonWait).toHaveBeenCalledTimes(1)
    await expect(provider.fetchBalance('releaseCreating1')).rejects.toThrow(
      'not opened'
    )
  })

  it('releaseAllWallets waits for an earlier release still stopping its daemons', async () => {
    const stopGate = createDeferred<undefined>()
    const stopping = buildFakeWallet({
      stopDaemonWait: jest.fn().mockReturnValue(stopGate.promise)
    })
    await openWallet('releaseEarlier1', stopping)

    const firstRelease = provider.releaseAllWallets()
    const secondReleased = jest.fn()
    const secondRelease = provider.releaseAllWallets().then(secondReleased)
    await flushPromises()
    expect(secondReleased).not.toHaveBeenCalled()

    stopGate.resolve(undefined)
    await Promise.all([firstRelease, secondRelease])
    expect(secondReleased).toHaveBeenCalledTimes(1)
  })

  it('a sync still running on a released wallet is not joined by the next wallet', async () => {
    const syncGate = createDeferred<undefined>()
    const released = buildFakeWallet({
      sync: jest
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockReturnValueOnce(syncGate.promise)
    })
    await openWallet('releaseSync1', released)
    const staleSync = provider.syncWallet('releaseSync1')

    await provider.releaseAllWallets()
    const next = buildFakeWallet()
    await openWallet('releaseSync1', next)
    await provider.syncWallet('releaseSync1')

    expect(next.sync).toHaveBeenCalledTimes(2)
    syncGate.resolve(undefined)
    await staleSync
  })

  it('releaseAllWallets fails an open whose first sync was still running', async () => {
    const syncGate = createDeferred<undefined>()
    const syncing = buildFakeWallet({
      stopDaemonWait: jest.fn().mockResolvedValue(undefined),
      sync: jest.fn().mockReturnValue(syncGate.promise)
    })
    Wallet.open.mockResolvedValueOnce(syncing)
    const opening = provider.openWallet({
      accountId: 'releaseSyncing1',
      datadir: '/tmp/releaseSyncing1',
      mnemonic: mnemonicFor('releaseSyncing1'),
      server: SERVER
    })
    await flushPromises()
    expect(syncing.sync).toHaveBeenCalledTimes(1)

    const releasing = provider.releaseAllWallets()
    syncGate.resolve(undefined)
    await releasing

    await expect(opening).rejects.toThrow('released while it was opening')
    expect(syncing.stopDaemonWait).toHaveBeenCalledTimes(1)
  })

  it('a cancelled open whose first sync fails keeps the next wallet cached', async () => {
    jest.useFakeTimers()
    try {
      const syncGate = createDeferred<undefined>()
      const syncing = buildFakeWallet({
        stopDaemonWait: jest.fn().mockResolvedValue(undefined),
        sync: jest.fn().mockReturnValue(syncGate.promise)
      })
      Wallet.open.mockResolvedValueOnce(syncing)
      const cancelled = provider.openWallet({
        accountId: 'releaseSyncFail1',
        datadir: '/tmp/releaseSyncFail1',
        mnemonic: mnemonicFor('releaseSyncFail1'),
        server: SERVER
      })
      await jest.advanceTimersByTimeAsync(0)
      expect(syncing.sync).toHaveBeenCalledTimes(1)

      const releasing = provider.releaseAllWallets()
      await jest.advanceTimersByTimeAsync(ARK_DAEMON_STOP_TIMEOUT_MS)
      await releasing
      const next = buildFakeWallet()
      Wallet.open.mockResolvedValueOnce(next)
      await provider.openWallet({
        accountId: 'releaseSyncFail1',
        datadir: '/tmp/releaseSyncFail1',
        mnemonic: mnemonicFor('releaseSyncFail1'),
        server: SERVER
      })

      syncGate.reject(new Error('sync failed'))
      await expect(cancelled).rejects.toThrow('sync failed')
      await expect(
        provider.syncWallet('releaseSyncFail1')
      ).resolves.toBeUndefined()
      expect(next.sync).toHaveBeenCalledTimes(2)
    } finally {
      jest.useRealTimers()
    }
  })

  it('concurrent syncWallet calls are coalesced into one native sync', async () => {
    const firstGate = createDeferred<undefined>()
    const secondGate = createDeferred<undefined>()
    const wallet = buildFakeWallet({
      sync: jest
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockReturnValueOnce(firstGate.promise)
        .mockReturnValueOnce(secondGate.promise)
    })
    await openWallet('sync1', wallet)

    const first = provider.syncWallet('sync1')
    const second = provider.syncWallet('sync1')
    expect(wallet.sync).toHaveBeenCalledTimes(2)
    firstGate.resolve(undefined)
    await Promise.all([first, second])

    const third = provider.syncWallet('sync1')
    expect(wallet.sync).toHaveBeenCalledTimes(3)
    secondGate.resolve(undefined)
    await third
  })

  it('offboardVtxos resolves with the txid when the wallet finishes first', async () => {
    const wallet = buildFakeWallet({
      offboardVtxos: jest.fn().mockResolvedValue({ txid: 'txid-offboard' })
    })
    await openWallet('off1', wallet)
    await expect(
      provider.offboardVtxos('off1', ['vtxo1'], 'tb1qdest')
    ).resolves.toBe('txid-offboard')
    expect(__countWalletNotificationListeners()).toBe(0)
  })

  it('subscribeNotifications forwards the movement payment hash', async () => {
    await openWallet('notify1', buildFakeWallet())
    const listener = jest.fn()
    const unsubscribe = provider.subscribeNotifications('notify1', listener)
    __emitWalletNotification(
      movementCreatedEvent('lightning_receive', '', 'ab')
    )
    unsubscribe()
    expect(listener).toHaveBeenCalledWith({
      accountId: 'notify1',
      effectiveBalanceSats: 0,
      movementId: 1,
      paymentHash: 'ab',
      status: 'pending',
      subsystemKind: 'lightning_receive',
      subsystemName: '',
      type: 'created'
    })
  })

  it('offboardVtxos resolves pending when the movement notification wins', async () => {
    const wallet = buildFakeWallet({
      offboardVtxos: jest.fn().mockReturnValue(new Promise(() => {}))
    })
    await openWallet('off2', wallet)
    const pending = provider.offboardVtxos('off2', ['vtxo1'], 'tb1qdest')
    __emitWalletNotification(movementCreatedEvent('offboard'))
    await expect(pending).resolves.toBe('pending')
    expect(__countWalletNotificationListeners()).toBe(0)
  })

  it('offboardVtxos ignores movement notifications of other subsystems', async () => {
    const wallet = buildFakeWallet({
      offboardVtxos: jest.fn().mockResolvedValue({ txid: 'txid-late' })
    })
    await openWallet('off3', wallet)
    const pending = provider.offboardVtxos('off3', ['vtxo1'], 'tb1qdest')
    __emitWalletNotification(movementCreatedEvent('arkoor'))
    await expect(pending).resolves.toBe('txid-late')
  })

  it('offboardVtxos rejects when the wallet operation fails first', async () => {
    const wallet = buildFakeWallet({
      offboardVtxos: jest.fn().mockRejectedValue(new Error('broadcast failed'))
    })
    await openWallet('off4', wallet)
    await expect(
      provider.offboardVtxos('off4', ['vtxo1'], 'tb1qdest')
    ).rejects.toThrow('broadcast failed')
    expect(__countWalletNotificationListeners()).toBe(0)
  })

  it('a late wallet failure after the notification win is swallowed', async () => {
    const walletOp = createDeferred<string>()
    const wallet = buildFakeWallet({
      offboardVtxos: jest.fn().mockReturnValue(walletOp.promise)
    })
    await openWallet('off5', wallet)
    const pending = provider.offboardVtxos('off5', ['vtxo1'], 'tb1qdest')
    __emitWalletNotification(movementCreatedEvent('offboard'))
    await expect(pending).resolves.toBe('pending')
    walletOp.reject(new Error('late failure'))
    await Promise.resolve()
    expect(__countWalletNotificationListeners()).toBe(0)
  })

  it('opens wallets with the delegated auto refresh strategy', async () => {
    await openWallet('refConfig1', buildFakeWallet())
    expect(Wallet.open).toHaveBeenCalledWith(
      expect.anything(),
      mnemonicFor('refConfig1'),
      expect.objectContaining({
        autoRefreshStrategy: AutoRefreshStrategy.Delegated
      }),
      expect.anything()
    )
  })

  it('refreshVtxos submits a delegated refresh to the server', async () => {
    const wallet = buildFakeWallet({
      refreshVtxos: jest.fn(),
      refreshVtxosDelegated: jest.fn().mockResolvedValue({ id: 3 })
    })
    await openWallet('ref1', wallet)
    await expect(
      provider.refreshVtxos('ref1', ['vtxo1', 'vtxo2'])
    ).resolves.toBeUndefined()
    expect(wallet.refreshVtxosDelegated).toHaveBeenCalledWith([
      'vtxo1',
      'vtxo2'
    ])
    expect(wallet.refreshVtxos).not.toHaveBeenCalled()
  })

  it('refreshVtxos rejects when the server refuses the refresh', async () => {
    const wallet = buildFakeWallet({
      refreshVtxosDelegated: jest
        .fn()
        .mockRejectedValue(new Error('rounds disabled'))
    })
    await openWallet('ref2', wallet)
    await expect(provider.refreshVtxos('ref2', ['vtxo1'])).rejects.toThrow(
      'rounds disabled'
    )
  })

  it('sendOnchain resolves with the offboard txid', async () => {
    const wallet = buildFakeWallet({
      sendOnchain: jest
        .fn()
        .mockResolvedValue({ movementId: 7, txid: 'offboard-txid' })
    })
    await openWallet('onchain1', wallet)
    await expect(
      provider.sendOnchain('onchain1', 'tb1qdest', 1000)
    ).resolves.toBe('offboard-txid')
    expect(__countWalletNotificationListeners()).toBe(0)
  })

  it('sendOnchain rejects after the timeout when nothing settles', async () => {
    jest.useFakeTimers()
    const wallet = buildFakeWallet({
      sendOnchain: jest.fn().mockReturnValue(new Promise(() => {}))
    })
    await openWallet('timeout1', wallet)
    const pending = provider.sendOnchain('timeout1', 'tb1qdest', 1000)
    await Promise.all([
      expect(pending).rejects.toThrow('no movement created within timeout'),
      jest.advanceTimersByTimeAsync(30_001)
    ])
    expect(__countWalletNotificationListeners()).toBe(0)
    jest.useRealTimers()
  })

  it('sendOnchain refuses a second send while the first is still running', async () => {
    const firstSend = createDeferred<{ movementId: number; txid: string }>()
    const wallet = buildFakeWallet({
      sendOnchain: jest
        .fn()
        .mockReturnValueOnce(firstSend.promise)
        .mockResolvedValue({ movementId: 8, txid: 'second-txid' })
    })
    await openWallet('sendBusy1', wallet)
    const first = provider.sendOnchain('sendBusy1', 'tb1qdest', 1000)

    await expect(
      provider.sendOnchain('sendBusy1', 'tb1qdest', 1000)
    ).rejects.toBeInstanceOf(ArkOperationBusyError)
    expect(wallet.sendOnchain).toHaveBeenCalledTimes(1)

    firstSend.resolve({ movementId: 7, txid: 'first-txid' })
    await expect(first).resolves.toBe('first-txid')
    await expect(
      provider.sendOnchain('sendBusy1', 'tb1qdest', 1000)
    ).resolves.toBe('second-txid')
  })

  it('a finishing offboard keeps the guard of another one that timed out', async () => {
    jest.useFakeTimers()
    const firstOffboard = createDeferred<{ txid: string }>()
    const secondOffboard = createDeferred<{ txid: string }>()
    const wallet = buildFakeWallet({
      offboardVtxos: jest
        .fn()
        .mockReturnValueOnce(firstOffboard.promise)
        .mockReturnValueOnce(secondOffboard.promise)
    })
    await openWallet('offGuard1', wallet)
    const timedOut = provider.offboardVtxos('offGuard1', ['vtxo1'], 'tb1qdest')
    await jest.advanceTimersByTimeAsync(10_000)
    const finishing = provider.offboardVtxos('offGuard1', ['vtxo2'], 'tb1qdest')
    await Promise.all([
      expect(timedOut).rejects.toThrow('no movement created within timeout'),
      jest.advanceTimersByTimeAsync(20_001)
    ])
    secondOffboard.resolve({ txid: 'second-txid' })
    await expect(finishing).resolves.toBe('second-txid')
    jest.useRealTimers()

    await expect(
      provider.offboardVtxos('offGuard1', ['vtxo3'], 'tb1qdest')
    ).rejects.toBeInstanceOf(ArkOperationBusyError)

    firstOffboard.resolve({ txid: 'first-txid' })
    await firstOffboard.promise
  })

  it('sendOnchain refuses a retry while a timed-out send still runs', async () => {
    jest.useFakeTimers()
    const firstSend = createDeferred<{ movementId: number; txid: string }>()
    const wallet = buildFakeWallet({
      sendOnchain: jest
        .fn()
        .mockReturnValueOnce(firstSend.promise)
        .mockResolvedValue({ movementId: 8, txid: 'second-txid' })
    })
    await openWallet('sendRetry1', wallet)
    const timedOut = provider.sendOnchain('sendRetry1', 'tb1qdest', 1000)
    await Promise.all([
      expect(timedOut).rejects.toThrow('no movement created within timeout'),
      jest.advanceTimersByTimeAsync(30_001)
    ])
    jest.useRealTimers()

    await expect(
      provider.sendOnchain('sendRetry1', 'tb1qdest', 1000)
    ).rejects.toThrow('still running')
    expect(wallet.sendOnchain).toHaveBeenCalledTimes(1)

    firstSend.resolve({ movementId: 7, txid: 'first-txid' })
    await firstSend.promise
    await Promise.resolve()
    await expect(
      provider.sendOnchain('sendRetry1', 'tb1qdest', 1000)
    ).resolves.toBe('second-txid')
  })

  describe('exits', () => {
    const TIP = 300

    function exitStatus(vtxoId: string, tag: string, inner = {}) {
      return { state: { inner: { tipHeight: TIP, ...inner }, tag }, vtxoId }
    }

    it('listExits maps every exit state and its progress', async () => {
      const wallet = buildFakeWallet({
        getVtxoById: jest.fn((id: string) =>
          id === 'gone'
            ? Promise.reject(new Error('not found'))
            : Promise.resolve({ amountSats: 5000n })
        ),
        listAllExits: jest.fn().mockResolvedValue([
          exitStatus('start', 'Start'),
          exitStatus('proc', 'Processing', {
            transactions: [
              exitTx('Confirmed'),
              exitTx('AwaitingCpfpBroadcast'),
              exitTx('AwaitingConfirmation')
            ]
          }),
          exitStatus('delta', 'AwaitingDelta', { claimableHeight: 320 }),
          exitStatus('ready', 'Claimable', {
            claimableSince: { height: 310 }
          }),
          exitStatus('claiming', 'ClaimInProgress', { claimTxid: 'c1' }),
          exitStatus('gone', 'Claimed', { txid: 'c2' }),
          exitStatus('spent', 'VtxoAlreadySpent'),
          exitStatus('swept', 'VtxoSwept'),
          exitStatus('cancel', 'Canceled')
        ])
      })
      await openWallet('exits1', wallet)

      const exits = await provider.listExits('exits1')

      expect(wallet.listAllExits).toHaveBeenCalledWith(false, false)
      expect(exits.map((exit) => exit.status)).toStrictEqual([
        'starting',
        'processing',
        'awaitingDelta',
        'claimable',
        'claimInProgress',
        'claimed',
        'alreadySpent',
        'swept',
        'canceled'
      ])
      expect(exits[1]).toMatchObject({
        amountSats: 5000,
        awaitingCpfpBroadcast: true,
        confirmedTxCount: 1,
        tipHeight: TIP,
        totalTxCount: 3
      })
      expect(exits[2].claimableAtHeight).toBe(320)
      expect(exits[3].claimableAtHeight).toBe(310)
      expect(exits[4].claimTxid).toBe('c1')
      expect(exits[5]).toMatchObject({
        amountSats: undefined,
        claimTxid: 'c2',
        vtxoId: 'gone'
      })
    })

    it('estimateEmergencyExitFee converts bigint fees', async () => {
      const wallet = buildFakeWallet({
        estimateEmergencyExitFee: jest.fn().mockResolvedValue({
          claimFeeSats: 200n,
          exitBroadcastFeeSats: 1000n,
          feeRateSatPerVb: 3n,
          totalFeeSats: 1200n
        })
      })
      await openWallet('exitFee1', wallet)

      await expect(
        provider.estimateEmergencyExitFee('exitFee1', ['v1'])
      ).resolves.toStrictEqual({
        claimFeeSats: 200,
        exitBroadcastFeeSats: 1000,
        feeRateSatPerVb: 3,
        totalFeeSats: 1200
      })
      expect(wallet.estimateEmergencyExitFee).toHaveBeenCalledWith(
        ['v1'],
        undefined,
        undefined,
        undefined
      )
    })

    it('buildExitClaim drains only the given exits to the address', async () => {
      const wallet = buildFakeWallet({
        drainExits: jest.fn().mockResolvedValue({
          feeSats: 150n,
          psbtBase64: 'cHNidP8=',
          skippedVtxoIds: ['v2'],
          vtxoIds: ['v1']
        })
      })
      await openWallet('exitClaim1', wallet)

      await expect(
        provider.buildExitClaim('exitClaim1', ['v1', 'v2'], 'tb1qdest', 2)
      ).resolves.toStrictEqual({
        feeSats: 150,
        psbtBase64: 'cHNidP8=',
        skippedVtxoIds: ['v2'],
        vtxoIds: ['v1']
      })
      expect(wallet.drainExits).toHaveBeenCalledWith(
        ['v1', 'v2'],
        false,
        'tb1qdest',
        2n
      )
    })

    it('buildExitClaim refuses an empty selection', async () => {
      const wallet = buildFakeWallet({ drainExits: jest.fn() })
      await openWallet('exitClaim2', wallet)

      await expect(
        provider.buildExitClaim('exitClaim2', [], 'tb1qdest', 2)
      ).rejects.toThrow('No exits selected for claim')
      expect(wallet.drainExits).not.toHaveBeenCalled()
    })

    it('signExitClaim extracts the signed transaction', async () => {
      const wallet = buildFakeWallet({
        signExitClaimInputs: jest.fn().mockResolvedValue('signed-psbt')
      })
      extractTxFromPsbt.mockReturnValue('signed-hex')
      await openWallet('exitSign1', wallet)

      await expect(
        provider.signExitClaim('exitSign1', 'unsigned-psbt')
      ).resolves.toBe('signed-hex')
      expect(wallet.signExitClaimInputs).toHaveBeenCalledWith('unsigned-psbt')
      expect(extractTxFromPsbt).toHaveBeenCalledWith('signed-psbt')
    })

    it('fetchOnchainFeeRates converts every speed to sat/vB', async () => {
      await openWalletWithOnchainFeeRate('exitRates1', 2000n)

      await expect(
        provider.fetchOnchainFeeRates('exitRates1')
      ).resolves.toStrictEqual({
        fastSatPerVb: 16,
        regularSatPerVb: 8,
        slowSatPerVb: 4
      })
    })
  })
})
