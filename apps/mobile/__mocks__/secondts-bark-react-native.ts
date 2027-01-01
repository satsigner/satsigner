// Jest mock for @secondts/bark-react-native (native uniffi module can't load
// in Jest). Tests import this file directly (relative path) to reach the
// __-prefixed helpers; jest.config.js maps the package name to this file so
// production code resolves to the same module instance.
type NotificationListener = (event: unknown) => void

export const Network = {
  Bitcoin: 'bitcoin',
  Regtest: 'regtest',
  Signet: 'signet',
  Testnet: 'testnet'
} as const

export const WalletNotification_Tags = {
  MovementCreated: 'MovementCreated',
  MovementUpdated: 'MovementUpdated'
} as const

export const LightningSendStatus_Tags = {
  InProgress: 'InProgress',
  Paid: 'Paid',
  Unknown: 'Unknown'
} as const

export const ExitState_Tags = {
  AwaitingDelta: 'AwaitingDelta',
  Canceled: 'Canceled',
  ClaimInProgress: 'ClaimInProgress',
  Claimable: 'Claimable',
  Claimed: 'Claimed',
  Processing: 'Processing',
  Start: 'Start',
  VtxoAlreadySpent: 'VtxoAlreadySpent',
  VtxoSwept: 'VtxoSwept'
} as const

export const ExitTxStatus_Tags = {
  AwaitingConfirmation: 'AwaitingConfirmation',
  AwaitingCpfpBroadcast: 'AwaitingCpfpBroadcast',
  AwaitingInputConfirmation: 'AwaitingInputConfirmation',
  Confirmed: 'Confirmed',
  VerifyInputs: 'VerifyInputs'
} as const

export const VtxoState_Tags = {
  Exited: 'Exited',
  Locked: 'Locked',
  Spendable: 'Spendable',
  Spent: 'Spent'
} as const

export const VtxoLockHolder_Tags = {
  Action: 'Action',
  Movement: 'Movement'
} as const

export const VtxoLockHolder = {
  Action: class {
    readonly tag = VtxoLockHolder_Tags.Action
    readonly inner: { id: string }

    constructor(inner: { id: string }) {
      this.inner = inner
    }
  }
}

export const AutoRefreshStrategy = {
  Delegated: 0,
  Disabled: 2,
  SelfSigned: 1
} as const

export const LogLevel = {
  Debug: 3,
  Error: 0,
  Info: 2,
  Trace: 4,
  Warn: 1
} as const

export const setLogger = jest.fn()

export const RecoveryStatus_Tags = {
  Completed: 'Completed',
  Failed: 'Failed',
  InProgress: 'InProgress',
  NotRun: 'NotRun'
} as const

export const RoundFlowKind = {
  AwaitingConfirmations: 3,
  Canceled: 5,
  DelegatedPending: 0,
  Failed: 4,
  Ongoing: 2,
  Pending: 1
} as const

export const extractTxFromPsbt = jest.fn()

export const Config = {
  create: (config: Record<string, unknown>) => config
}

export const Wallet = {
  instanceOf: (_obj: unknown): boolean => false,
  open: jest.fn()
}

function buildFakeOnchainWallet() {
  return {
    balance: jest.fn(),
    newAddress: jest.fn(),
    sync: jest.fn(),
    tipHeight: jest.fn(() => Promise.resolve(0))
  }
}

export const OnchainWallet = {
  default_: jest.fn(() => Promise.resolve(buildFakeOnchainWallet())),
  instanceOf: (_obj: unknown): boolean => false
}

const notificationInstances = new Set<WalletNotifications>()

export class WalletNotifications {
  private listeners = new Set<NotificationListener>()

  constructor(_wallet: unknown) {
    notificationInstances.add(this)
  }

  subscribe(listener: NotificationListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  emit(event: unknown): void {
    for (const listener of this.listeners) {
      listener(event)
    }
  }

  get listenerCount(): number {
    return this.listeners.size
  }
}

export function __emitWalletNotification(event: unknown): void {
  for (const instance of notificationInstances) {
    instance.emit(event)
  }
}

export function __countWalletNotificationListeners(): number {
  return [...notificationInstances].reduce(
    (sum, instance) => sum + instance.listenerCount,
    0
  )
}

export function __resetBarkMock(): void {
  notificationInstances.clear()
  Wallet.open.mockReset()
}
