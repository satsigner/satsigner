import type { Currency } from '@/types/models/Blockchain'
import type { Backend, Network } from '@/types/settings/blockchain'

export type DashboardBrantaMode = 'off' | 'manual' | 'always'

export type DashboardSection = 'signer' | 'explorer' | 'converter'

export type TabViewMode = 'dashboard' | 'list'

export type ExplorerNetwork = Extract<Network, 'bitcoin' | 'signet'>

export type DashboardWidgetSize =
  | 'full'
  | 'hero'
  | 'companion'
  | 'half'
  | 'tall'
  | 'compact'

export type DashboardWidgetTone = 'default' | 'elevated' | 'accent' | 'warning'

export type LayoutableWidget = {
  id: string
  size: DashboardWidgetSize
  estimatedHeight?: number
}

export type DashboardLayoutBand<T extends LayoutableWidget> =
  | { kind: 'full'; widget: T }
  | { kind: 'asymmetric'; hero: T; companions: [T, T] }
  | { kind: 'pair'; left: T; right: T }
  | { kind: 'masonry'; left: T[]; right: T[] }

export type SignerLayerKey = 'bitcoin' | 'lightning' | 'ark' | 'ecash' | 'nostr'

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
  btcPrice: number
  privacyMode: boolean
  totalBalanceSats: number
  watchOnlyBalanceSats: number
  excludedPasswordProtectedCount: number
  bitcoin: {
    active: boolean
    accountCount: number
    watchOnlyCount: number
    balanceSats: number
    mempoolPendingSats: number
    utxoCount: number
    syncingCount: number
    topAccountName?: string
  }
  ark: {
    active: boolean
    accountCount: number
    spendableSats: number
    pendingSats: number
    needsRefreshSats: number
    vtxoCount: number
  }
  ecash: {
    active: boolean
    accountCount: number
    balanceSats: number
    mintCount: number
    connectedMints: number
  }
  lightning: {
    active: boolean
    isConnected: boolean
    balanceSats: number
    channelCount: number
    alias?: string
  }
  nostr: {
    active: boolean
    identityCount: number
    activeAlias?: string
    relayConnected: boolean
    nip46PendingCount: number
    nip46SessionCount: number
  }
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
    fillRatio: number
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
  label: string
}

export type ConverterDashboardData = {
  btcPrice: number
  fiatCurrency: Currency
  fetchCurrentPrices: boolean
  satsPerFiatUnit: number
  quickPresets: ConverterQuickPreset[]
  energy: {
    configured: boolean
    rpcUrl: string
    miningAddress: string
    opReturnContent: string
  }
  blockHeight: number | null
  halvingRemainingBlocks: number | null
  nextHalvingTimestampSec: number | null
}

export type DashboardDesignScenario<T> = {
  id: string
  label: string
  subtitle: string
  data: T
}
