import type { Href } from 'expo-router'

import { SATS_PER_BITCOIN } from '@/constants/btc'
import type {
  ConverterDashboardData,
  DashboardWidgetSize,
  DashboardWidgetTone,
  ExplorerDashboardData,
  ExplorerNetwork,
  LayoutableWidget,
  SignerDashboardData,
  SignerLayerKey
} from '@/types/ui/dashboard'

export const BLOCKS_PER_HALVING = 210_000
export const BLOCKS_PER_DIFFICULTY_EPOCH = 2016
export const MINUTES_PER_BLOCK = 10
export const MINUTES_PER_DAY = 1440
export const PRIVACY_MASK = '••••••'

export type SignerWidgetKind =
  | 'onboarding'
  | 'unifiedBalance'
  | 'statLayers'
  | 'statAlerts'
  | 'bitcoin'
  | 'ark'
  | 'ecash'
  | 'lightning'
  | 'nostr'
  | 'calendar'
  | 'agentSessions'
  | 'branta'
  | 'uncreatedLayers'
  | 'layerSetup'

export type SignerWidgetDescriptor = LayoutableWidget & {
  kind: SignerWidgetKind
  tone: DashboardWidgetTone
  route?: Href
  layer?: SignerLayerKey
}

export type ExplorerWidgetKind =
  | 'chaintip'
  | 'feeFast'
  | 'feeEconomy'
  | 'mempool'
  | 'difficulty'
  | 'halving'
  | 'nodeStatus'
  | 'quickLookup'
  | 'networkToggle'

export type ExplorerWidgetDescriptor = LayoutableWidget & {
  kind: ExplorerWidgetKind
  tone: DashboardWidgetTone
  route?: Href
}

export type ConverterWidgetKind =
  | 'btcPrice'
  | 'satsPerFiat'
  | 'oneHundredKSats'
  | 'quickPresets'
  | 'energy'
  | 'blockTime'

export type ConverterWidgetDescriptor = LayoutableWidget & {
  kind: ConverterWidgetKind
  tone: DashboardWidgetTone
  route?: Href
}

export const SIGNER_LAYER_ROUTES: Record<SignerLayerKey, Href> = {
  ark: '/signer/ark',
  bitcoin: '/signer/bitcoin/accountList',
  ecash: '/signer/ecash',
  lightning: '/signer/lightning',
  nostr: '/signer/nostr'
}

export type SplitAmount = {
  value: string
  unit: string
}

export const EMPTY_VALUE = '—'
// Marks where an amount node goes inside a translated sentence.
export const AMOUNT_SLOT = '\u0000'

// The unit stays hidden while masked: BTC versus sats would reveal magnitude.
export function splitSatsAmount(
  sats: number,
  privacyMode = false
): SplitAmount {
  if (privacyMode) {
    return { unit: '', value: PRIVACY_MASK }
  }
  if (Math.abs(sats) >= SATS_PER_BITCOIN) {
    return { unit: 'BTC', value: (sats / SATS_PER_BITCOIN).toFixed(4) }
  }
  return { unit: 'sats', value: Math.round(sats).toLocaleString('en-US') }
}

export function splitFiatAmount(
  sats: number,
  btcPrice: number,
  currency: string,
  privacyMode = false
): SplitAmount {
  if (privacyMode) {
    return { unit: '', value: PRIVACY_MASK }
  }
  if (btcPrice <= 0) {
    return { unit: '', value: EMPTY_VALUE }
  }
  const fiat = (sats / SATS_PER_BITCOIN) * btcPrice
  return {
    unit: currency,
    value: fiat.toLocaleString('en-US', {
      maximumFractionDigits: 2,
      minimumFractionDigits: 2
    })
  }
}

export function splitBtcPrice(price: number, currency: string): SplitAmount {
  if (price <= 0) {
    return { unit: '', value: EMPTY_VALUE }
  }
  return { unit: currency, value: Math.round(price).toLocaleString('en-US') }
}

export function plainAmount(value: string | number, unit = ''): SplitAmount {
  return {
    unit,
    value: typeof value === 'number' ? value.toLocaleString('en-US') : value
  }
}

function joinAmount({ value, unit }: SplitAmount) {
  return unit ? `${value} ${unit}` : value
}

export function formatSatsCompact(sats: number, privacyMode = false): string {
  return joinAmount(splitSatsAmount(sats, privacyMode))
}

export function formatFiatValue(
  sats: number,
  btcPrice: number,
  currency: string,
  privacyMode = false
): string {
  return joinAmount(splitFiatAmount(sats, btcPrice, currency, privacyMode))
}

export function formatBtcPrice(price: number, currency: string): string {
  return joinAmount(splitBtcPrice(price, currency))
}

export function splitAroundAmountSlot(text: string) {
  const index = text.indexOf(AMOUNT_SLOT)
  if (index === -1) {
    return { after: '', before: text }
  }
  return {
    after: text.slice(index + AMOUNT_SLOT.length),
    before: text.slice(0, index)
  }
}

export function computeHalvingSnapshot(blockHeight: number | null) {
  if (blockHeight === null || blockHeight <= 0) {
    return {
      estimatedDays: null,
      progressPercent: 0,
      remainingBlocks: null
    }
  }
  const blocksIntoEpoch = blockHeight % BLOCKS_PER_HALVING
  const remainingBlocks = BLOCKS_PER_HALVING - blocksIntoEpoch
  const progressPercent = Math.round(
    (blocksIntoEpoch / BLOCKS_PER_HALVING) * 100
  )
  const estimatedDays = Math.round(
    (remainingBlocks * MINUTES_PER_BLOCK) / MINUTES_PER_DAY
  )
  return {
    estimatedDays,
    progressPercent,
    remainingBlocks
  }
}

export function computeDifficultySnapshot(blockHeight: number | null) {
  if (blockHeight === null || blockHeight <= 0) {
    return {
      estimatedChangePercent: null,
      progressPercent: 0,
      remainingBlocks: null
    }
  }
  const blocksIntoEpoch = blockHeight % BLOCKS_PER_DIFFICULTY_EPOCH
  const remainingBlocks = BLOCKS_PER_DIFFICULTY_EPOCH - blocksIntoEpoch
  const progressPercent = Math.round(
    (blocksIntoEpoch / BLOCKS_PER_DIFFICULTY_EPOCH) * 100
  )
  return {
    estimatedChangePercent: null,
    progressPercent,
    remainingBlocks
  }
}

export function countActiveSignerLayers(data: SignerDashboardData): number {
  return [
    data.bitcoin.active,
    data.ark.active,
    data.ecash.active,
    data.lightning.active,
    data.nostr.active
  ].filter(Boolean).length
}

export function countSignerActionableAlerts(data: SignerDashboardData): number {
  const arkExpiryAlert = data.ark.needsRefreshSats > 0 ? 1 : 0
  const nip46Alerts = data.nostr.nip46PendingCount
  const agentSignAlerts = data.agentSessions.active
    ? data.agentSessions.summary.pendingSignatures
    : 0
  const calendarAlerts = data.calendar.active ? data.calendar.upcomingCount : 0
  return arkExpiryAlert + nip46Alerts + agentSignAlerts + calendarAlerts
}

const LAYER_SETUP_HEIGHT = 140

// The onboarding card leads with Bitcoin, so the setup tiles cover the rest.
// An odd tile out spans the full width instead of leaving a hole in the grid.
export function buildSignerOnboardingWidgets(
  uncreatedLayers: SignerLayerKey[]
): SignerWidgetDescriptor[] {
  const setupLayers = uncreatedLayers.filter((layer) => layer !== 'bitcoin')
  const hasOddTile = setupLayers.length % 2 === 1

  const setupWidgets = setupLayers.map(
    (layer, index): SignerWidgetDescriptor => ({
      estimatedHeight: LAYER_SETUP_HEIGHT,
      id: `signer-setup-${layer}`,
      kind: 'layerSetup',
      layer,
      route: SIGNER_LAYER_ROUTES[layer],
      size: hasOddTile && index === setupLayers.length - 1 ? 'full' : 'half',
      tone: 'default'
    })
  )

  return [
    {
      estimatedHeight: 236,
      id: 'signer-onboarding',
      kind: 'onboarding',
      route: SIGNER_LAYER_ROUTES.bitcoin,
      size: 'full',
      tone: 'elevated'
    },
    ...setupWidgets
  ]
}

export function buildSignerDashboardWidgets(
  data: SignerDashboardData
): SignerWidgetDescriptor[] {
  const activeLayersCount = countActiveSignerLayers(data)
  const hasAnyContent =
    activeLayersCount > 0 || data.calendar.active || data.agentSessions.active

  if (!hasAnyContent) {
    return buildSignerOnboardingWidgets(data.uncreatedLayers)
  }

  const widgets: SignerWidgetDescriptor[] = []
  const alertCount = countSignerActionableAlerts(data)
  const useAsymmetricHero = activeLayersCount >= 2 || alertCount > 0

  if (useAsymmetricHero) {
    const hasPendingAgentSigs =
      data.agentSessions.active &&
      data.agentSessions.summary.pendingSignatures > 0
    widgets.push(
      {
        estimatedHeight: 204,
        id: 'signer-unified-balance',
        kind: 'unifiedBalance',
        route: SIGNER_LAYER_ROUTES.bitcoin,
        size: 'hero',
        tone: 'elevated'
      },
      {
        estimatedHeight: 96,
        id: 'signer-stat-layers',
        kind: 'statLayers',
        size: 'companion',
        tone: 'default'
      },
      {
        estimatedHeight: 96,
        id: 'signer-stat-alerts',
        kind: 'statAlerts',
        ...(hasPendingAgentSigs ? { route: SIGNER_LAYER_ROUTES.nostr } : {}),
        size: 'companion',
        tone: alertCount > 0 ? 'warning' : 'default'
      }
    )
  } else {
    widgets.push({
      estimatedHeight: 180,
      id: 'signer-unified-balance',
      kind: 'unifiedBalance',
      route: SIGNER_LAYER_ROUTES.bitcoin,
      size: 'full',
      tone: 'elevated'
    })
  }

  if (data.agentSessions.active) {
    const hasPendingSig = data.agentSessions.summary.pendingSignatures > 0
    widgets.push({
      estimatedHeight: hasPendingSig ? 156 : 148,
      id: 'signer-agent-sessions',
      kind: 'agentSessions',
      route: SIGNER_LAYER_ROUTES.nostr,
      size: hasPendingSig ? 'full' : 'tall',
      tone: hasPendingSig ? 'warning' : 'accent'
    })
  }

  if (data.bitcoin.active) {
    const bitcoinSize: DashboardWidgetSize =
      activeLayersCount === 1 ? 'full' : 'tall'
    widgets.push({
      estimatedHeight: bitcoinSize === 'full' ? 148 : 176,
      id: 'signer-bitcoin',
      kind: 'bitcoin',
      route: SIGNER_LAYER_ROUTES.bitcoin,
      size: bitcoinSize,
      tone: 'default'
    })
  }

  if (data.ark.active) {
    const needsRefresh = data.ark.needsRefreshSats > 0
    widgets.push({
      estimatedHeight: needsRefresh ? 168 : 132,
      id: 'signer-ark',
      kind: 'ark',
      route: SIGNER_LAYER_ROUTES.ark,
      size: needsRefresh ? 'tall' : 'half',
      tone: needsRefresh ? 'warning' : 'default'
    })
  }

  if (data.ecash.active) {
    widgets.push({
      estimatedHeight: 126,
      id: 'signer-ecash',
      kind: 'ecash',
      route: SIGNER_LAYER_ROUTES.ecash,
      size: 'half',
      tone: 'default'
    })
  }

  if (data.lightning.active) {
    widgets.push({
      estimatedHeight: 126,
      id: 'signer-lightning',
      kind: 'lightning',
      route: SIGNER_LAYER_ROUTES.lightning,
      size: 'half',
      tone: 'default'
    })
  }

  if (data.nostr.active) {
    const hasNip46 = data.nostr.nip46PendingCount > 0
    widgets.push({
      estimatedHeight: hasNip46 ? 160 : 126,
      id: 'signer-nostr',
      kind: 'nostr',
      route: SIGNER_LAYER_ROUTES.nostr,
      size: hasNip46 ? 'tall' : 'half',
      tone: hasNip46 ? 'warning' : 'default'
    })
  }

  if (data.branta.active) {
    widgets.push({
      estimatedHeight: 100,
      id: 'signer-branta',
      kind: 'branta',
      route: '/settings/security',
      size: 'compact',
      tone: 'accent'
    })
  }

  if (data.calendar.active && data.calendar.reminders.length > 0) {
    widgets.push({
      estimatedHeight: 172,
      id: 'signer-calendar',
      kind: 'calendar',
      route: SIGNER_LAYER_ROUTES.nostr,
      size: 'full',
      tone: 'elevated'
    })
  }

  if (data.uncreatedLayers.length > 0) {
    widgets.push({
      estimatedHeight: 92,
      id: 'signer-uncreated',
      kind: 'uncreatedLayers',
      size: 'full',
      tone: 'default'
    })
  }

  return widgets
}

// The explorer reads public chain data only, so it can always prefer Mainnet;
// Signet steps in only when Mainnet has no server or does not answer.
// A refetch of a query without data reports `pending`, not `error`, so the
// last outcome is read from the update times, which a refetch keeps.
export function didLastFetchFail(state: {
  dataUpdatedAt: number
  errorUpdatedAt: number
}) {
  return state.errorUpdatedAt > state.dataUpdatedAt
}

export function resolveExplorerNetwork(
  preferred: ExplorerNetwork,
  mainnetAvailable: boolean
): { network: ExplorerNetwork; isFallback: boolean } {
  if (preferred === 'signet') {
    return { isFallback: false, network: 'signet' }
  }
  if (!mainnetAvailable) {
    return { isFallback: true, network: 'signet' }
  }
  return { isFallback: false, network: 'bitcoin' }
}

const NETWORK_TOGGLE_WIDGET: ExplorerWidgetDescriptor = {
  estimatedHeight: 132,
  id: 'explorer-network',
  kind: 'networkToggle',
  size: 'full',
  tone: 'default'
}

export function buildExplorerDashboardWidgets(
  data: ExplorerDashboardData
): ExplorerWidgetDescriptor[] {
  if (!data.connected && data.blockHeight === null) {
    return [
      {
        estimatedHeight: 152,
        id: 'explorer-node-offline',
        kind: 'nodeStatus',
        route: '/explorer/node',
        size: 'full',
        tone: 'warning'
      },
      NETWORK_TOGGLE_WIDGET,
      {
        estimatedHeight: 112,
        id: 'explorer-quick-lookup',
        kind: 'quickLookup',
        route: '/explorer/transaction',
        size: 'full',
        tone: 'default'
      }
    ]
  }

  const highFees = (data.fees.fast ?? 0) >= 40

  return [
    {
      estimatedHeight: 196,
      id: 'explorer-chaintip',
      kind: 'chaintip',
      route: '/explorer/chaintip',
      size: 'hero',
      tone: 'elevated'
    },
    {
      estimatedHeight: 94,
      id: 'explorer-fee-fast',
      kind: 'feeFast',
      route: '/explorer/mempool',
      size: 'companion',
      tone: highFees ? 'warning' : 'accent'
    },
    {
      estimatedHeight: 94,
      id: 'explorer-fee-economy',
      kind: 'feeEconomy',
      route: '/explorer/mempool',
      size: 'companion',
      tone: 'default'
    },
    {
      estimatedHeight: 112,
      id: 'explorer-mempool',
      kind: 'mempool',
      route: '/explorer/mempool',
      size: 'full',
      tone: data.mempool.fillRatio >= 0.8 ? 'warning' : 'default'
    },
    {
      estimatedHeight: 128,
      id: 'explorer-difficulty',
      kind: 'difficulty',
      route: '/explorer/difficulty',
      size: 'half',
      tone: 'default'
    },
    {
      estimatedHeight: 128,
      id: 'explorer-halving',
      kind: 'halving',
      route: '/explorer/halving',
      size: 'half',
      tone: 'default'
    },
    {
      estimatedHeight: 112,
      id: 'explorer-node-status',
      kind: 'nodeStatus',
      route: '/explorer/node',
      size: 'half',
      tone: data.connected ? 'default' : 'warning'
    },
    {
      estimatedHeight: 112,
      id: 'explorer-quick-lookup',
      kind: 'quickLookup',
      route: '/explorer/block',
      size: 'half',
      tone: 'default'
    },
    NETWORK_TOGGLE_WIDGET
  ]
}

export function buildConverterDashboardWidgets(
  data: ConverterDashboardData
): ConverterWidgetDescriptor[] {
  const hasPrice = data.btcPrice > 0

  if (!hasPrice) {
    return [
      {
        estimatedHeight: 156,
        id: 'converter-btc-price',
        kind: 'btcPrice',
        route: '/converter/currency',
        size: 'full',
        tone: 'elevated'
      },
      {
        estimatedHeight: 132,
        id: 'converter-energy',
        kind: 'energy',
        route: '/converter/energy',
        size: 'half',
        tone: data.energy.configured ? 'accent' : 'default'
      },
      {
        estimatedHeight: 132,
        id: 'converter-block-time',
        kind: 'blockTime',
        route: '/converter/time',
        size: 'half',
        tone: 'default'
      }
    ]
  }

  return [
    {
      estimatedHeight: 196,
      id: 'converter-btc-price',
      kind: 'btcPrice',
      route: '/converter/currency',
      size: 'hero',
      tone: 'elevated'
    },
    {
      estimatedHeight: 94,
      id: 'converter-sats-per-fiat',
      kind: 'satsPerFiat',
      route: '/converter/currency',
      size: 'companion',
      tone: 'accent'
    },
    {
      estimatedHeight: 94,
      id: 'converter-100k-sats',
      kind: 'oneHundredKSats',
      route: '/converter/currency',
      size: 'companion',
      tone: 'default'
    },
    {
      estimatedHeight: 116,
      id: 'converter-quick-presets',
      kind: 'quickPresets',
      route: '/converter/currency',
      size: 'full',
      tone: 'default'
    },
    {
      estimatedHeight: data.energy.configured ? 148 : 120,
      id: 'converter-energy',
      kind: 'energy',
      route: '/converter/energy',
      size: 'half',
      tone: data.energy.configured ? 'accent' : 'default'
    },
    {
      estimatedHeight: 120,
      id: 'converter-block-time',
      kind: 'blockTime',
      route: '/converter/time',
      size: 'half',
      tone: 'default'
    }
  ]
}
