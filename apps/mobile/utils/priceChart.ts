import { DAYS_PER_YEAR, MS_PER_SECOND } from '@/constants/time'
import type { ConverterPricePoint } from '@/types/ui/dashboard'
import { formatNumber } from '@/utils/format'

export const PRICE_CHART_DAYS = 30
export const PRICE_CHART_HEIGHT = 220
export const PRICE_CHART_LOADER_SIZE = 40
/** Matches `Layout.mainContainer.paddingHorizontal` (`6%`). */
export const MAIN_HORIZONTAL_PAD_RATIO = 0.06
const PRICE_DOMAIN_Y_PAD_RATIO = 0.1
const PRICE_DOMAIN_Y_PAD_FALLBACK = 1
const PRICE_CHART_DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short'
})
const PRICE_CHART_TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit'
})
const PRICE_CHART_MONTH_FORMATTER = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  year: '2-digit'
})
const PRICE_CHART_YEAR_FORMATTER = new Intl.DateTimeFormat(undefined, {
  year: 'numeric'
})
// The longest periods whose axis ticks still need times, days or months to
// differ from each other.
const TIME_AXIS_MAX_DAYS = 2
const DATE_AXIS_MAX_DAYS = DAYS_PER_YEAR - 1
const MONTH_AXIS_MAX_DAYS = 5 * DAYS_PER_YEAR
const COMPACT_FIAT_DECIMALS = 1
const TIME_AXIS_FIAT_DECIMALS = 2
const BELOW_ONE_FIAT_DECIMALS = 2

export const PRICE_CHART_PADDING = {
  bottom: 28,
  left: 12,
  right: 28,
  top: 8
} as const

export const PRICE_CHART_TICK_COUNT = {
  x: 6,
  y: 5
} as const

export type PriceChartPoint = {
  price: number
  x: number
}

export type PriceChartDomain = {
  x: [number, number]
  y: [number, number]
}

function numberPair(a: number, b: number): [number, number] {
  return [a, b]
}

export function toPriceChartPoints(
  points: ConverterPricePoint[],
  logScale: boolean
): PriceChartPoint[] {
  return points.map(({ price, time }) => ({
    price: logScale ? Math.log10(price) : price,
    x: time
  }))
}

export function priceDomainFromData(
  data: PriceChartPoint[],
  logScale = false
): PriceChartDomain | undefined {
  if (data.length === 0) {
    return undefined
  }
  // Zero marks a missing linear price, but it is the logarithm of a price of 1.
  const prices = data.map((d) => d.price).filter((p) => logScale || p > 0)
  const xValues = data.map((d) => d.x)
  if (prices.length === 0 || xValues.length === 0) {
    return undefined
  }
  const minY = Math.min(...prices)
  const maxY = Math.max(...prices)
  const padY =
    (maxY - minY) * PRICE_DOMAIN_Y_PAD_RATIO || PRICE_DOMAIN_Y_PAD_FALLBACK
  return {
    x: numberPair(Math.min(...xValues), Math.max(...xValues)),
    y: numberPair(minY - padY, maxY + padY)
  }
}

function formatPriceChartDate(timestampSeconds: number) {
  return PRICE_CHART_DATE_FORMATTER.format(
    new Date(timestampSeconds * MS_PER_SECOND)
  )
}

export function formatCompactFiat(
  value: number,
  decimals = COMPACT_FIAT_DECIMALS
): string {
  if (value >= 1_000_000) {
    return `${formatNumber(value / 1_000_000, decimals)}M`
  }
  if (value >= 1000) {
    return `${formatNumber(value / 1000, decimals)}k`
  }
  const isBelowOne = value > 0 && value < 1
  return formatNumber(value, isBelowOne ? BELOW_ONE_FIAT_DECIMALS : 0)
}

function getPriceAxisDateFormatter(periodDays: number) {
  if (periodDays <= TIME_AXIS_MAX_DAYS) {
    return PRICE_CHART_TIME_FORMATTER
  }
  if (periodDays <= DATE_AXIS_MAX_DAYS) {
    return PRICE_CHART_DATE_FORMATTER
  }
  if (periodDays <= MONTH_AXIS_MAX_DAYS) {
    return PRICE_CHART_MONTH_FORMATTER
  }
  return PRICE_CHART_YEAR_FORMATTER
}

export function formatPriceAxisDate(
  timestampSeconds: number,
  periodDays: number
): string {
  return getPriceAxisDateFormatter(periodDays).format(
    new Date(timestampSeconds * MS_PER_SECOND)
  )
}

export function formatPriceAxisValue(
  value: number,
  periodDays: number,
  logScale: boolean
): string {
  return formatCompactFiat(
    logScale ? 10 ** value : value,
    periodDays <= TIME_AXIS_MAX_DAYS
      ? TIME_AXIS_FIAT_DECIMALS
      : COMPACT_FIAT_DECIMALS
  )
}

export function formatPriceChartXLabel(value: unknown): string {
  return formatPriceChartDate(Number(value))
}

export function formatPriceChartYLabel(value: unknown): string {
  return formatCompactFiat(Number(value))
}

export function formatSpotPriceDisplay(
  loading: boolean,
  spotPrice: number
): string {
  if (loading && spotPrice <= 0) {
    return '--'
  }
  if (spotPrice > 0) {
    return formatNumber(spotPrice, 0)
  }
  return '--'
}
