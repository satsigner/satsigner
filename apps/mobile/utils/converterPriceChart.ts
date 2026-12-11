import { DEFAULT_FIAT_PRICE_API_URL } from '@/constants/fiatPriceApi'
import { SECONDS_PER_DAY } from '@/constants/time'
import { t } from '@/locales'
import type {
  ConverterPriceChartData,
  ConverterPriceChartSource,
  ConverterPricePoint
} from '@/types/ui/dashboard'

const PRICE_CHART_PERIOD_DAYS = 90

export function getRemoteProviderLabel(providerUrl: string | null): string {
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
