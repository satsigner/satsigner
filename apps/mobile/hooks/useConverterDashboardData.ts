import { useShallow } from 'zustand/react/shallow'

import { getLocalPriceSeries } from '@/api/localPrices'
import { SATS_PER_BITCOIN } from '@/constants/btc'
import { CONVERTER_QUICK_PRESETS } from '@/constants/dashboard'
import { MS_PER_SECOND } from '@/constants/time'
import { useChainTip } from '@/hooks/useChainTip'
import { useEnergyStore } from '@/store/energy'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import type {
  ConverterDashboardData,
  ConverterPriceChartData,
  ConverterPriceChartSource,
  ConverterPricePoint
} from '@/types/ui/dashboard'
import { nextHalvingHeight } from '@/utils/bitcoin/consensus'
import { estimateDateForHeight } from '@/utils/bitcoinTime'
import { computeHalvingSnapshot } from '@/utils/dashboardData'

const PRICE_CHART_PERIOD_DAYS = 90
const SECONDS_PER_DAY = 86_400

function getRemoteProviderLabel(
  provider: 'mempool' | 'custom',
  customUrl: string
): string {
  if (provider !== 'custom') {
    return 'Mempool'
  }
  const trimmed = customUrl.trim()
  if (!trimmed) {
    return 'Custom'
  }
  try {
    return new URL(trimmed).hostname
  } catch {
    return 'Custom'
  }
}

function buildPriceChartData({
  btcPrice,
  priceSource,
  remoteProviderLabel,
  localSeries,
  fetchHistoricalPrices,
  fetchCurrentPrices
}: {
  btcPrice: number
  priceSource: ConverterPriceChartSource
  remoteProviderLabel: string
  localSeries: ConverterPricePoint[]
  fetchHistoricalPrices: boolean
  fetchCurrentPrices: boolean
}): ConverterPriceChartData {
  const empty: ConverterPriceChartData = {
    maxPrice: null,
    minPrice: null,
    periodChangePercent: null,
    periodDays: PRICE_CHART_PERIOD_DAYS,
    points: [],
    source: 'none',
    sourceLabel: ''
  }

  if (!fetchHistoricalPrices && !fetchCurrentPrices) {
    return empty
  }

  const baseSeries =
    fetchHistoricalPrices && localSeries.length > 0
      ? localSeries.slice(-PRICE_CHART_PERIOD_DAYS)
      : []

  const points: ConverterPricePoint[] = [...baseSeries]
  const nowSec = Math.floor(Date.now() / MS_PER_SECOND)
  const lastPoint = points.at(-1)

  if (
    fetchCurrentPrices &&
    btcPrice > 0 &&
    priceSource === 'remote' &&
    (!lastPoint || nowSec - lastPoint.time >= SECONDS_PER_DAY / 2)
  ) {
    points.push({ price: btcPrice, time: nowSec })
  }

  if (points.length < 2) {
    return empty
  }

  const prices = points.map((p) => p.price)
  const minPrice = Math.min(...prices)
  const maxPrice = Math.max(...prices)
  const firstPrice = points[0].price
  const latestPrice = points.at(-1)?.price ?? firstPrice
  const periodChangePercent =
    firstPrice > 0 ? ((latestPrice - firstPrice) / firstPrice) * 100 : null

  const source: ConverterPriceChartSource =
    priceSource === 'remote' && fetchCurrentPrices ? 'remote' : 'local'
  const sourceLabel =
    source === 'remote' ? `${remoteProviderLabel} + Local` : 'Local bundle'

  return {
    maxPrice,
    minPrice,
    periodChangePercent,
    periodDays: PRICE_CHART_PERIOD_DAYS,
    points,
    source,
    sourceLabel
  }
}

export function useConverterDashboardData(): ConverterDashboardData {
  const [btcPrice, fiatCurrency, storePriceSource] = usePriceStore(
    useShallow((state) => [
      state.btcPrice,
      state.fiatCurrency,
      state.priceSource
    ])
  )
  const [
    fetchCurrentPrices,
    fetchHistoricalPrices,
    privacyMode,
    fiatPriceProvider,
    fiatPriceApiUrl
  ] = useSettingsStore(
    useShallow((state) => [
      state.fetchCurrentPrices,
      state.fetchHistoricalPrices,
      state.privacyMode,
      state.fiatPriceProvider,
      state.fiatPriceApiUrl
    ])
  )
  const [rpcUrl, miningAddress, opReturnContent] = useEnergyStore(
    useShallow((state) => [
      state.rpcUrl,
      state.miningAddress,
      state.opReturnContent
    ])
  )
  const { height: blockHeight, timestampSec } = useChainTip()
  const halving = computeHalvingSnapshot(blockHeight)
  const nextHalvingTimestampSec =
    blockHeight !== null && timestampSec !== null
      ? estimateDateForHeight(nextHalvingHeight(blockHeight), {
          height: blockHeight,
          timestampSec
        }).getTime() / MS_PER_SECOND
      : null
  const effectivePrice = fetchCurrentPrices ? btcPrice : 0
  const effectiveSource: ConverterPriceChartSource =
    effectivePrice > 0 ? storePriceSource : 'none'
  const remoteProviderLabel = getRemoteProviderLabel(
    fiatPriceProvider,
    fiatPriceApiUrl
  )
  const priceSourceLabel =
    effectiveSource === 'remote'
      ? remoteProviderLabel
      : effectiveSource === 'local'
        ? 'Local bundle'
        : ''
  const satsPerFiatUnit =
    effectivePrice > 0 ? SATS_PER_BITCOIN / effectivePrice : 0

  const localSeries = fetchHistoricalPrices
    ? getLocalPriceSeries(fiatCurrency)
    : []
  const priceChart = buildPriceChartData({
    btcPrice: effectivePrice,
    fetchCurrentPrices,
    fetchHistoricalPrices,
    localSeries,
    priceSource: effectiveSource,
    remoteProviderLabel
  })

  return {
    blockHeight,
    btcPrice: effectivePrice,
    energy: {
      configured: Boolean(rpcUrl.trim() || miningAddress.trim()),
      miningAddress,
      opReturnContent,
      rpcUrl
    },
    fetchCurrentPrices,
    fiatCurrency,
    halvingProgressPercent: halving.progressPercent,
    halvingRemainingBlocks: halving.remainingBlocks,
    nextHalvingTimestampSec,
    priceChart,
    priceSource: effectiveSource,
    priceSourceLabel,
    privacyMode,
    quickPresets: CONVERTER_QUICK_PRESETS,
    satsPerFiatUnit
  }
}
