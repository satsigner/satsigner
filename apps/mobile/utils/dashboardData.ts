import type { Href } from 'expo-router'

import { SATS_PER_BITCOIN } from '@/constants/btc'
import type {
  ConverterDashboardData,
  DashboardWidgetTone,
  ExplorerDashboardData,
  ExplorerNetwork,
  ExplorerRoute,
  LayoutableWidget,
  SignerDashboardData,
  SignerLayerKey
} from '@/types/ui/dashboard'
import type { CurrencyUnit } from '@/types/ui/displayPreferences'
import { formatSpacedSatsAmount, getCurrencyUnitLabel } from '@/utils/format'
import { nostrAccountHref } from '@/utils/nostrNavigation'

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
  | 'txLabels'
  | 'calendar'
  | 'agentSessions'
  | 'branta'
  | 'uncreatedLayers'
  | 'layerSetup'
  | 'quickActions'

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
  route?: ExplorerRoute
}

export type ConverterWidgetKind =
  | 'btcPrice'
  | 'satsPerFiat'
  | 'oneHundredKSats'
  | 'priceChart'
  | 'quickPresets'
  | 'energy'
  | 'blockTime'
  | 'quickActions'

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

export type SignerWalletAction = 'send' | 'receive'

export function resolveSignerQuickActionRoute(
  data: SignerDashboardData,
  action: SignerWalletAction
): Href {
  if (data.bitcoin.active) {
    if (data.bitcoin.accountCount === 1 && data.bitcoin.singleAccountId) {
      return action === 'send'
        ? {
            params: { id: data.bitcoin.singleAccountId },
            pathname: '/signer/bitcoin/account/[id]/signAndSend/selectUtxoList'
          }
        : {
            params: { id: data.bitcoin.singleAccountId },
            pathname: '/signer/bitcoin/account/[id]/receive'
          }
    }
    return {
      params: { action },
      pathname: '/signer/bitcoin/accountList'
    }
  }
  if (data.ark.active) {
    if (data.ark.accountCount === 1 && data.ark.singleAccountId) {
      return action === 'send'
        ? {
            params: { id: data.ark.singleAccountId },
            pathname: '/signer/ark/account/[id]/send'
          }
        : {
            params: { id: data.ark.singleAccountId },
            pathname: '/signer/ark/account/[id]/receive'
          }
    }
    return {
      params: { action },
      pathname: '/signer/ark'
    }
  }
  if (data.lightning.active) {
    return action === 'send'
      ? '/signer/lightning/pay'
      : '/signer/lightning/invoice'
  }
  if (data.ecash.active) {
    return {
      params: { action },
      pathname: '/signer/ecash'
    }
  }
  return SIGNER_LAYER_ROUTES.bitcoin
}

export function resolveSignerNostrRoute(
  data: SignerDashboardData,
  segment: 'chat' | 'calendar'
): Href {
  if (!data.nostr.activeNpub) {
    return SIGNER_LAYER_ROUTES.nostr
  }
  return nostrAccountHref(data.nostr.activeNpub, segment)
}

export type SplitAmount = {
  value: string
  unit: string
}

export const EMPTY_VALUE = '—'
const PRICE_BELOW_ONE_DECIMALS = 2
const PRICE_CHANGE_DECIMALS = 1
// Marks where an amount node goes inside a translated sentence.
export const AMOUNT_SLOT = '\u0000'

export function splitSatsAmount(
  sats: number,
  privacyMode = false,
  currencyUnit: CurrencyUnit = 'sats',
  useZeroPadding = false
): SplitAmount {
  if (privacyMode) {
    return { unit: '', value: PRIVACY_MASK }
  }
  const value = formatSpacedSatsAmount(
    Math.round(sats),
    0,
    currencyUnit,
    useZeroPadding
  )
  return { unit: getCurrencyUnitLabel(currencyUnit), value }
}

export function splitSatsPerFiat(
  satsPerFiatUnit: number,
  unit: string
): SplitAmount {
  if (satsPerFiatUnit <= 0 || !Number.isFinite(satsPerFiatUnit)) {
    return { unit: '', value: EMPTY_VALUE }
  }
  if (satsPerFiatUnit < 10) {
    return {
      unit,
      value: satsPerFiatUnit.toLocaleString('en-US', {
        maximumFractionDigits: 2,
        minimumFractionDigits: satsPerFiatUnit < 1 ? 2 : 1
      })
    }
  }
  return {
    unit,
    value: Math.round(satsPerFiatUnit).toLocaleString('en-US')
  }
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
  const maximumFractionDigits = price < 1 ? PRICE_BELOW_ONE_DECIMALS : 0
  return {
    unit: currency,
    value: price.toLocaleString('en-US', { maximumFractionDigits })
  }
}

export function formatMaskedBtcPrice(
  price: number | null,
  currency: string,
  privacyMode: boolean
): string {
  return privacyMode ? PRIVACY_MASK : splitBtcPrice(price ?? 0, currency).value
}

export function formatPriceChange(
  changePercent: number | null,
  privacyMode: boolean
): string | null {
  if (privacyMode) {
    return PRIVACY_MASK
  }
  if (changePercent === null) {
    return null
  }
  const sign = changePercent > 0 ? '+' : ''
  const value = changePercent.toLocaleString('en-US', {
    maximumFractionDigits: PRICE_CHANGE_DECIMALS,
    minimumFractionDigits: PRICE_CHANGE_DECIMALS
  })
  return `${sign}${value}%`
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

export function formatSatsCompact(
  sats: number,
  privacyMode = false,
  currencyUnit: CurrencyUnit = 'sats',
  useZeroPadding = false
): string {
  return joinAmount(
    splitSatsAmount(sats, privacyMode, currencyUnit, useZeroPadding)
  )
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

export function countSignerBalanceAccounts(data: SignerDashboardData): number {
  return (
    data.bitcoin.accountCount +
    data.ark.accountCount +
    data.ecash.accountCount +
    (data.lightning.active ? 1 : 0)
  )
}

export function countSignerActionableAlerts(data: SignerDashboardData): number {
  const btcExposedAlert = (data.bitcoin.exposedAddressCount ?? 0) > 0 ? 1 : 0
  const arkExpiryAlert = data.ark.needsRefreshSats > 0 ? 1 : 0
  const nip46Alerts = data.nostr.nip46PendingCount
  const agentSignAlerts = data.agentSessions.active
    ? data.agentSessions.summary.pendingSignatures
    : 0
  const calendarAlerts = data.calendar.active ? data.calendar.upcomingCount : 0
  return (
    btcExposedAlert +
    arkExpiryAlert +
    nip46Alerts +
    agentSignAlerts +
    calendarAlerts
  )
}

// The onboarding card leads with Bitcoin, so the setup tiles cover the rest.
// Odd trailing tiles automatically promote to full width in `planDashboardLayout`.
export function buildSignerOnboardingWidgets(
  uncreatedLayers: SignerLayerKey[]
): SignerWidgetDescriptor[] {
  const setupLayers = uncreatedLayers.filter((layer) => layer !== 'bitcoin')

  const setupWidgets = setupLayers.map(
    (layer): SignerWidgetDescriptor => ({
      id: `signer-setup-${layer}`,
      kind: 'layerSetup',
      layer,
      route: SIGNER_LAYER_ROUTES[layer],
      size: 'half',
      tone: 'default'
    })
  )

  return [
    {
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
  const totalAccounts = countSignerBalanceAccounts(data)
  const showUnifiedBalance = totalAccounts >= 2

  if (showUnifiedBalance) {
    widgets.push({
      id: 'signer-unified-balance',
      kind: 'unifiedBalance',
      route: SIGNER_LAYER_ROUTES.bitcoin,
      size: 'full',
      tone: 'elevated'
    })
  }

  if (activeLayersCount >= 2 || alertCount > 0) {
    const hasPendingAgentSigs =
      data.agentSessions.active &&
      data.agentSessions.summary.pendingSignatures > 0
    widgets.push(
      {
        id: 'signer-stat-layers',
        kind: 'statLayers',
        size: 'half',
        tone: 'default'
      },
      {
        id: 'signer-stat-alerts',
        kind: 'statAlerts',
        ...(hasPendingAgentSigs ? { route: SIGNER_LAYER_ROUTES.nostr } : {}),
        size: 'half',
        tone: alertCount > 0 ? 'warning' : 'default'
      }
    )
  }

  if (data.agentSessions.active) {
    const hasPendingSig = data.agentSessions.summary.pendingSignatures > 0
    widgets.push({
      id: 'signer-agent-sessions',
      kind: 'agentSessions',
      route: SIGNER_LAYER_ROUTES.nostr,
      size: 'full',
      tone: hasPendingSig ? 'warning' : 'accent'
    })
  }

  if (data.bitcoin.active) {
    widgets.push({
      id: 'signer-bitcoin',
      kind: 'bitcoin',
      route: SIGNER_LAYER_ROUTES.bitcoin,
      size: 'half',
      tone:
        !showUnifiedBalance && activeLayersCount === 1 ? 'elevated' : 'default'
    })
  }

  if (data.ark.active) {
    const needsRefresh = data.ark.needsRefreshSats > 0
    widgets.push({
      id: 'signer-ark',
      kind: 'ark',
      route: SIGNER_LAYER_ROUTES.ark,
      size: 'half',
      tone: needsRefresh
        ? 'warning'
        : !showUnifiedBalance && activeLayersCount === 1
          ? 'elevated'
          : 'default'
    })
  }

  if (data.ecash.active) {
    widgets.push({
      id: 'signer-ecash',
      kind: 'ecash',
      route: SIGNER_LAYER_ROUTES.ecash,
      size: 'half',
      tone:
        !showUnifiedBalance && activeLayersCount === 1 ? 'elevated' : 'default'
    })
  }

  if (data.lightning.active) {
    widgets.push({
      id: 'signer-lightning',
      kind: 'lightning',
      route: SIGNER_LAYER_ROUTES.lightning,
      size: 'half',
      tone:
        !showUnifiedBalance && activeLayersCount === 1 ? 'elevated' : 'default'
    })
  }

  if (data.nostr.active) {
    const hasNip46 = data.nostr.nip46PendingCount > 0
    widgets.push({
      id: 'signer-nostr',
      kind: 'nostr',
      route: SIGNER_LAYER_ROUTES.nostr,
      size: 'half',
      tone: hasNip46 ? 'warning' : 'default'
    })
  }

  if (data.branta.active) {
    widgets.push({
      id: 'signer-branta',
      kind: 'branta',
      route: '/settings/security',
      size: 'half',
      tone: 'accent'
    })
  }

  if (data.txLabels.length > 0) {
    widgets.push({
      id: 'signer-tx-labels',
      kind: 'txLabels',
      size: 'full',
      tone: 'default'
    })
  }

  if (data.calendar.active && data.calendar.reminders.length > 0) {
    widgets.push({
      id: 'signer-calendar',
      kind: 'calendar',
      route: SIGNER_LAYER_ROUTES.nostr,
      size: 'full',
      tone: 'elevated'
    })
  }

  if (data.uncreatedLayers.length > 0) {
    widgets.push({
      id: 'signer-uncreated',
      kind: 'uncreatedLayers',
      size: 'full',
      tone: 'default'
    })
  }

  widgets.push({
    id: 'signer-quick-actions',
    kind: 'quickActions',
    size: 'full',
    tone: 'default'
  })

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
        id: 'explorer-node-offline',
        kind: 'nodeStatus',
        route: '/explorer/node',
        size: 'full',
        tone: 'warning'
      },
      NETWORK_TOGGLE_WIDGET,
      {
        id: 'explorer-quick-lookup',
        kind: 'quickLookup',
        route: '/explorer/transaction',
        size: 'full',
        tone: 'default'
      }
    ]
  }

  const highFees = (data.fees.fast ?? 0) >= 40
  const mempoolCongested = (data.mempool.fillRatio ?? 0) >= 0.8

  return [
    {
      id: 'explorer-chaintip',
      kind: 'chaintip',
      route: '/explorer/chaintip',
      size: 'full',
      tone: 'elevated'
    },
    {
      id: 'explorer-fee-fast',
      kind: 'feeFast',
      route: '/explorer/mempool',
      size: 'half',
      tone: highFees ? 'warning' : 'accent'
    },
    {
      id: 'explorer-fee-economy',
      kind: 'feeEconomy',
      route: '/explorer/mempool',
      size: 'half',
      tone: 'default'
    },
    {
      id: 'explorer-mempool',
      kind: 'mempool',
      route: '/explorer/mempool',
      size: 'full',
      tone: mempoolCongested ? 'warning' : 'default'
    },
    {
      id: 'explorer-difficulty',
      kind: 'difficulty',
      route: '/explorer/difficulty',
      size: 'half',
      tone: 'default'
    },
    {
      id: 'explorer-halving',
      kind: 'halving',
      route: '/explorer/halving',
      size: 'half',
      tone: 'default'
    },
    {
      id: 'explorer-node-status',
      kind: 'nodeStatus',
      route: '/explorer/node',
      size: 'full',
      tone: data.connected ? 'default' : 'warning'
    },
    NETWORK_TOGGLE_WIDGET,
    {
      id: 'explorer-quick-lookup',
      kind: 'quickLookup',
      route: '/explorer/block',
      size: 'full',
      tone: 'default'
    }
  ]
}

export function buildConverterDashboardWidgets(
  data: ConverterDashboardData
): ConverterWidgetDescriptor[] {
  const hasPrice = data.btcPrice > 0

  if (!hasPrice) {
    return [
      {
        id: 'converter-btc-price',
        kind: 'btcPrice',
        route: '/converter/currency',
        size: 'full',
        tone: 'elevated'
      },
      {
        id: 'converter-price-chart',
        kind: 'priceChart',
        route:
          data.priceChart.source === 'none'
            ? '/settings/fiat'
            : '/converter/priceChart',
        size: 'full',
        tone: 'default'
      },
      {
        id: 'converter-energy',
        kind: 'energy',
        route: '/converter/energy',
        size: 'half',
        tone: data.energy.configured ? 'accent' : 'default'
      },
      {
        id: 'converter-block-time',
        kind: 'blockTime',
        route: '/converter/time',
        size: 'half',
        tone: 'default'
      },
      {
        id: 'converter-quick-actions',
        kind: 'quickActions',
        size: 'full',
        tone: 'default'
      }
    ]
  }

  return [
    {
      id: 'converter-btc-price',
      kind: 'btcPrice',
      route: '/converter/currency',
      size: 'full',
      tone: 'elevated'
    },
    {
      id: 'converter-sats-per-fiat',
      kind: 'satsPerFiat',
      route: '/converter/currency',
      size: 'half',
      tone: 'accent'
    },
    {
      id: 'converter-100k-sats',
      kind: 'oneHundredKSats',
      route: '/converter/currency',
      size: 'half',
      tone: 'default'
    },
    {
      id: 'converter-price-chart',
      kind: 'priceChart',
      route: '/converter/priceChart',
      size: 'full',
      tone: 'default'
    },
    {
      id: 'converter-quick-presets',
      kind: 'quickPresets',
      route: '/converter/currency',
      size: 'full',
      tone: 'default'
    },
    {
      id: 'converter-energy',
      kind: 'energy',
      route: '/converter/energy',
      size: 'half',
      tone: data.energy.configured ? 'accent' : 'default'
    },
    {
      id: 'converter-block-time',
      kind: 'blockTime',
      route: '/converter/time',
      size: 'half',
      tone: 'default'
    },
    {
      id: 'converter-quick-actions',
      kind: 'quickActions',
      size: 'full',
      tone: 'default'
    }
  ]
}
