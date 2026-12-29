import { MS_PER_SECOND } from '@/constants/time'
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

export function formatCompactFiat(value: number): string {
  if (value >= 1_000_000) {
    return `${formatNumber(value / 1_000_000, 1)}M`
  }
  if (value >= 1000) {
    return `${formatNumber(value / 1000, 1)}k`
  }
  return formatNumber(value, 0)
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
