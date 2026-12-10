import { useShallow } from 'zustand/react/shallow'

import { getLocalPriceSeries } from '@/api/localPrices'
import { SATS_PER_BITCOIN } from '@/constants/btc'
import { CONVERTER_QUICK_PRESETS } from '@/constants/dashboard'
import { DEFAULT_FIAT_PRICE_API_URL } from '@/constants/fiatPriceApi'
import { MS_PER_SECOND } from '@/constants/time'
import { useChainTip } from '@/hooks/useChainTip'
import { t } from '@/locales'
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

function getRemoteProviderLabel(providerUrl: string | null): string {
  const trimmed = providerUrl?.trim() ?? ''
  if (!trimmed || trimmed === DEFAULT_FIAT_PRICE_API_URL) {
    return 'Mempool'
  }
  try {
    return new URL(trimmed).hostname
  } catch {
    return t('dashboard.converter.sourceCustom')
  }
}

export function buildPriceChartData({
  btcPrice,
  priceFetchedAtSec,
  priceSource,
  remoteProviderLabel,
  localSeries,
  fetchHistoricalPrices,
  fetchCurrentPrices
}: {
  btcPrice: number
  priceFetchedAtSec: number | null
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
  const lastPoint = points.at(-1)

  if (
    fetchCurrentPrices &&
    btcPrice > 0 &&
    priceSource === 'remote' &&
    priceFetchedAtSec !== null &&
    (!lastPoint || priceFetchedAtSec - lastPoint.time >= SECONDS_PER_DAY / 2)
  ) {
    points.push({ price: btcPrice, time: priceFetchedAtSec })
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

  const firstTime = points[0].time
  const latestTime = points.at(-1)?.time ?? firstTime
  const periodDays = Math.max(
    1,
    Math.round((latestTime - firstTime) / SECONDS_PER_DAY)
  )

  const source: ConverterPriceChartSource =
    priceSource === 'remote' && fetchCurrentPrices ? 'remote' : 'local'
  const sourceLabel =
    source === 'remote'
      ? t('dashboard.converter.sourceCombined', {
          local: t('dashboard.converter.sourceLocal'),
          remote: remoteProviderLabel
        })
      : t('dashboard.converter.sourceLocalBundle')

  return {
    maxPrice,
    minPrice,
    periodChangePercent,
    periodDays,
    points,
    source,
    sourceLabel
  }
}

export function useConverterDashboardData(): ConverterDashboardData {
  const [
    btcPrice,
    fiatCurrency,
    priceFetchedAtSec,
    storePriceSource,
    priceProviderUrl
  ] = usePriceStore(
    useShallow((state) => [
      state.btcPrice,
      state.fiatCurrency,
      state.priceFetchedAtSec,
      state.priceSource,
      state.priceProviderUrl
    ])
  )
  const [fetchCurrentPrices, fetchHistoricalPrices, privacyMode] =
    useSettingsStore(
      useShallow((state) => [
        state.fetchCurrentPrices,
        state.fetchHistoricalPrices,
        state.privacyMode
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
  const remoteProviderLabel = getRemoteProviderLabel(priceProviderUrl)
  const priceSourceLabel =
    effectiveSource === 'remote'
      ? remoteProviderLabel
      : effectiveSource === 'local'
        ? t('dashboard.converter.sourceLocalBundle')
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
    priceFetchedAtSec,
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
