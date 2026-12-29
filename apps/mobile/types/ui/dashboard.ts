import type { Currency } from '@/types/models/Blockchain'
import type { Backend, Network } from '@/types/settings/blockchain'
import type { CurrencyUnit } from '@/types/ui/displayPreferences'
import type { ServerPrivacy } from '@/utils/serverPrivacy'

export type DashboardBrantaMode = 'off' | 'manual' | 'always'

export type DashboardSection = 'signer' | 'explorer' | 'converter'

export type TabViewMode = 'dashboard' | 'list'

export type ExplorerNetwork = Extract<Network, 'bitcoin' | 'signet'>

export type ExplorerRoute =
  | '/explorer/address'
  | '/explorer/block'
  | '/explorer/chain'
  | '/explorer/chaintip'
  | '/explorer/difficulty'
  | '/explorer/halving'
  | '/explorer/mempool'
  | '/explorer/node'
  | '/explorer/transaction'

export type DashboardWidgetSize = 'full' | 'half'

export type DashboardWidgetTone = 'default' | 'elevated' | 'accent' | 'warning'

export type LayoutableWidget = {
  id: string
  size: DashboardWidgetSize
}

export type DashboardLayoutBand<T extends LayoutableWidget> =
  | { kind: 'full'; widget: T }
  | { kind: 'pair'; left: T; right: T }

export type SignerLayerKey = 'bitcoin' | 'lightning' | 'ark' | 'ecash' | 'nostr'

export type SignerProtocolKey = 'bitcoin' | 'ark' | 'ecash' | 'lightning'

export type ProtocolLabelStats = {
  protocol: SignerProtocolKey
  labeled: number
  unlabeled: number
  total: number
}

export type SignerCalendarReminder = {
  id: string
  title: string
  timeLabel: string
  dateLabel: string
  invited?: boolean
}

export type SignerAgentSessionSummary = {
  activeSessions: number
  pendingSignatures: number
  workingCount: number
  latestPeerName: string
  latestStatusLabel: string
  lastReplyCostSats?: number
}

export type SignerDashboardData = {
  network: Network
  fiatCurrency: Currency
  currencyUnit: CurrencyUnit
  useZeroPadding: boolean
  btcPrice: number
  privacyMode: boolean
  totalBalanceSats: number
  watchOnlyBalanceSats: number
  excludedPasswordProtectedCount: number
  bitcoin: {
    active: boolean
    accountCount: number
    singleAccountId?: string
    watchOnlyCount: number
    balanceSats: number
    mempoolPendingSats: number
    utxoCount: number
    syncingCount: number
    topAccountName?: string
    exposedAddressCount?: number
    exposedSats?: number
  }
  ark: {
    active: boolean
    accountCount: number
    singleAccountId?: string
    totalSats: number
    spendableSats: number
    onchainSats: number
    pendingSats: number
    boardingSats: number
    needsRefreshSats: number
    vtxoCount: number
  }
  ecash: {
    active: boolean
    accountCount: number
    singleAccountId?: string
    balanceSats: number
    includedInTotal: boolean
    mintCount: number
    connectedMints: number
    mintStatuses: boolean[]
  }
  lightning: {
    active: boolean
    isConnected: boolean
    balanceSats: number
    localBalanceSats: number
    remoteBalanceSats: number
    onchainBalanceSats: number
    includedInTotal: boolean
    channelCount: number
    alias?: string
  }
  nostr: {
    active: boolean
    identityCount: number
    activeAlias?: string
    activeNpub?: string
    relayConnected: boolean
    nip46PendingCount: number
    nip46SessionCount: number
  }
  txLabels: ProtocolLabelStats[]
  calendar: {
    active: boolean
    upcomingCount: number
    reminders: SignerCalendarReminder[]
  }
  agentSessions: {
    active: boolean
    summary: SignerAgentSessionSummary
  }
  branta: {
    active: boolean
    mode: DashboardBrantaMode
    verifiedCount: number
  }
  uncreatedLayers: SignerLayerKey[]
}

export type ExplorerDashboardData = {
  network: Network
  preferredNetwork: ExplorerNetwork
  // True when Mainnet was preferred but unreachable, so Signet is shown.
  networkFallback: boolean
  connected: boolean
  backend: Backend
  serverPrivacy: ServerPrivacy
  serverName: string
  serverUrl: string
  blockHeight: number | null
  blockHashShort: string | null
  minutesSinceBlock: number | null
  fees: {
    fast: number | null
    medium: number | null
    economy: number | null
  }
  mempool: {
    txCount: number | null
    vsizeMb: number | null
    fillRatio: number | null
  }
  difficulty: {
    progressPercent: number
    estimatedChangePercent: number | null
    remainingBlocks: number | null
  }
  halving: {
    remainingBlocks: number | null
    estimatedDays: number | null
    progressPercent: number
  }
}

export type ConverterQuickPreset = {
  sats: number
  labelKey: string
}

export type ConverterPriceChartSource = 'remote' | 'local' | 'none'

export type ConverterPriceChartInterval =
  | '1D'
  | '1M'
  | 'YTD'
  | '1Y'
  | '5Y'
  | '10Y'
  | 'MAX'

export type ConverterPricePoint = {
  time: number
  price: number
}

export type ConverterPriceChartData = {
  points: ConverterPricePoint[]
  source: ConverterPriceChartSource
  sourceLabel: string
  minPrice: number | null
  maxPrice: number | null
  periodChangePercent: number | null
  periodDays: number
  interval?: ConverterPriceChartInterval
}

export type ConverterDashboardData = {
  btcPrice: number
  fiatCurrency: Currency
  fetchCurrentPrices: boolean
  privacyMode: boolean
  priceSource: ConverterPriceChartSource
  priceSourceLabel: string
  satsPerFiatUnit: number
  quickPresets: ConverterQuickPreset[]
  priceChart: ConverterPriceChartData
  energy: {
    configured: boolean
    rpcUrl: string
    miningAddress: string
    opReturnContent: string
  }
  blockHeight: number | null
  halvingRemainingBlocks: number | null
  halvingProgressPercent: number
  nextHalvingTimestampSec: number | null
}

export type DashboardDesignScenario<T> = {
  id: string
  label: string
  subtitle: string
  data: T
}
