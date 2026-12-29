import { DEFAULT_FIAT_PRICE_API_URL } from '@/constants/fiatPriceApi'
import { MS_PER_SECOND, SECONDS_PER_DAY } from '@/constants/time'
import { t } from '@/locales'
import type {
  ConverterPriceChartData,
  ConverterPriceChartInterval,
  ConverterPriceChartSource,
  ConverterPricePoint
} from '@/types/ui/dashboard'

export const CONVERTER_CHART_INTERVALS: readonly ConverterPriceChartInterval[] =
  ['1D', '1M', 'YTD', '1Y', '5Y', '10Y', 'MAX']

export const CONVERTER_DASHBOARD_CHART_INTERVALS: readonly ConverterPriceChartInterval[] =
  ['1D', '1M', 'YTD', '1Y', '5Y', 'MAX']

export const DEFAULT_CONVERTER_CHART_INTERVAL: ConverterPriceChartInterval =
  '1Y'

const DAYS_IN_DAY = 1
const DAYS_IN_MONTH = 30
const DAYS_IN_YEAR = 365
const DAYS_IN_FIVE_YEARS = 5 * DAYS_IN_YEAR
const DAYS_IN_TEN_YEARS = 10 * DAYS_IN_YEAR
const MAX_RENDER_POINTS = 360

const INTERVAL_DEFAULT_DAYS: Record<ConverterPriceChartInterval, number> = {
  '10Y': DAYS_IN_TEN_YEARS,
  '1D': DAYS_IN_DAY,
  '1M': DAYS_IN_MONTH,
  '1Y': DAYS_IN_YEAR,
  '5Y': DAYS_IN_FIVE_YEARS,
  MAX: DAYS_IN_TEN_YEARS,
  YTD: DAYS_IN_MONTH
}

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

/** The real number of days when the prices do not match an interval. */
export function getChartPeriodLabel({
  interval,
  periodDays
}: Pick<ConverterPriceChartData, 'interval' | 'periodDays'>): string {
  return interval ?? t('dashboard.converter.chartPeriod', { days: periodDays })
}

export function getIntervalCutoffSec(
  interval: ConverterPriceChartInterval,
  latestTimeSec: number
): number | null {
  if (interval === 'MAX') {
    return null
  }
  if (interval === 'YTD') {
    const latestDate = new Date(latestTimeSec * MS_PER_SECOND)
    const janFirstUtc = Date.UTC(latestDate.getUTCFullYear(), 0, 1)
    return Math.floor(janFirstUtc / MS_PER_SECOND)
  }
  return latestTimeSec - INTERVAL_DEFAULT_DAYS[interval] * SECONDS_PER_DAY
}

export function sliceSeriesByInterval(
  series: ConverterPricePoint[],
  interval: ConverterPriceChartInterval
): ConverterPricePoint[] {
  if (series.length === 0) {
    return []
  }
  const latest = series.at(-1)
  if (!latest) {
    return []
  }
  const cutoff = getIntervalCutoffSec(interval, latest.time)
  if (cutoff === null) {
    return [...series]
  }
  const filtered = series.filter((point) => point.time >= cutoff)
  // A daily bundle only has 1-2 points inside a 1D window; include the prior
  // close so the chart can draw a valid 2-point segment when no hourly data
  // is present.
  if (filtered.length < 2 && series.length >= 2) {
    return series.slice(-2)
  }
  return filtered
}

export function downsamplePriceSeries(
  points: ConverterPricePoint[],
  maxPoints = MAX_RENDER_POINTS
): ConverterPricePoint[] {
  if (points.length <= maxPoints || maxPoints < 3) {
    return points
  }
  const result: ConverterPricePoint[] = [points[0]]
  const interiorSlots = maxPoints - 2
  const span = points.length - 2
  const step = span / interiorSlots
  for (let i = 0; i < interiorSlots; i += 1) {
    const index = 1 + Math.floor(i * step)
    result.push(points[index])
  }
  const last = points.at(-1)
  if (last) {
    result.push(last)
  }
  return result
}

export function mergeSeriesWithRemoteSpot({
  localSeries,
  remoteSeries,
  btcPrice,
  priceFetchedAtSec,
  priceSource,
  fetchHistoricalPrices,
  fetchCurrentPrices
}: {
  localSeries: ConverterPricePoint[]
  remoteSeries?: ConverterPricePoint[]
  btcPrice: number
  priceFetchedAtSec: number | null
  priceSource: ConverterPriceChartSource
  fetchHistoricalPrices: boolean
  fetchCurrentPrices: boolean
}): ConverterPricePoint[] {
  const merged = new Map<number, ConverterPricePoint>()

  if (fetchHistoricalPrices) {
    for (const point of localSeries) {
      merged.set(point.time, point)
    }
    if (remoteSeries) {
      for (const point of remoteSeries) {
        merged.set(point.time, point)
      }
    }
  }

  // The API sends -1 for a currency it has no price of at that time.
  const points = [...merged.values()]
    .filter((point) => point.price > 0)
    .toSorted((a, b) => a.time - b.time)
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

  return points
}

export function buildPriceChartData({
  btcPrice,
  priceFetchedAtSec,
  priceSource,
  remoteProviderLabel,
  localSeries,
  remoteSeries,
  fetchHistoricalPrices,
  fetchCurrentPrices,
  interval = DEFAULT_CONVERTER_CHART_INTERVAL,
  maxPoints = MAX_RENDER_POINTS
}: {
  btcPrice: number
  priceFetchedAtSec: number | null
  priceSource: ConverterPriceChartSource
  remoteProviderLabel: string
  localSeries: ConverterPricePoint[]
  remoteSeries?: ConverterPricePoint[]
  fetchHistoricalPrices: boolean
  fetchCurrentPrices: boolean
  interval?: ConverterPriceChartInterval
  maxPoints?: number
}): ConverterPriceChartData {
  const empty: ConverterPriceChartData = {
    interval,
    maxPrice: null,
    minPrice: null,
    periodChangePercent: null,
    periodDays: INTERVAL_DEFAULT_DAYS[interval],
    points: [],
    source: 'none',
    sourceLabel: ''
  }

  if (!fetchHistoricalPrices && !fetchCurrentPrices) {
    return empty
  }

  const combined = mergeSeriesWithRemoteSpot({
    btcPrice,
    fetchCurrentPrices,
    fetchHistoricalPrices,
    localSeries,
    priceFetchedAtSec,
    priceSource,
    remoteSeries
  })

  const windowed = sliceSeriesByInterval(combined, interval)

  if (windowed.length < 2) {
    return empty
  }

  const prices = windowed.map((p) => p.price)
  const minPrice = Math.min(...prices)
  const maxPrice = Math.max(...prices)
  const firstPrice = windowed[0].price
  const latestPrice = windowed.at(-1)?.price ?? firstPrice
  const periodChangePercent =
    firstPrice > 0 ? ((latestPrice - firstPrice) / firstPrice) * 100 : null

  const firstTime = windowed[0].time
  const latestTime = windowed.at(-1)?.time ?? firstTime
  const periodDays = Math.max(
    1,
    Math.round((latestTime - firstTime) / SECONDS_PER_DAY)
  )

  const hasRemotePoints =
    (remoteSeries !== undefined && remoteSeries.length > 0) ||
    (priceSource === 'remote' && fetchCurrentPrices)
  const hasLocalPoints = fetchHistoricalPrices && localSeries.length > 0

  // With too few prices inside the interval, older ones stand in for it.
  const cutoff = getIntervalCutoffSec(interval, latestTime)
  const isInterval = cutoff === null || firstTime >= cutoff - SECONDS_PER_DAY

  const source: ConverterPriceChartSource = hasRemotePoints ? 'remote' : 'local'
  const sourceLabel =
    hasRemotePoints && hasLocalPoints
      ? t('dashboard.converter.sourceCombined', {
          local: t('dashboard.converter.sourceLocal'),
          remote: remoteProviderLabel
        })
      : hasRemotePoints
        ? remoteProviderLabel
        : t('dashboard.converter.sourceLocalBundle')

  return {
    interval: isInterval ? interval : undefined,
    maxPrice,
    minPrice,
    periodChangePercent,
    periodDays,
    points: downsamplePriceSeries(windowed, maxPoints),
    source,
    sourceLabel
  }
}
