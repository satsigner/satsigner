import { z } from 'zod'

import { MS_PER_SECOND } from '@/constants/time'
import { CurrencySchema } from '@/types/models/Blockchain'
import type { Currency } from '@/types/models/Blockchain'
import type { BundledClose } from '@/types/ui/historyChart'

const FIAT_CURRENCIES: Currency[] = [
  'AUD',
  'CAD',
  'CHF',
  'EUR',
  'GBP',
  'JPY',
  'USD'
]

const PriceBundleSchema = z.object({
  currency: CurrencySchema,
  generatedAt: z.string(),
  prices: z.array(z.number().nullable()),
  times: z.array(z.number())
})

type PriceBundle = z.infer<typeof PriceBundleSchema>

const bundleCache = new Map<Currency, PriceBundle>()
const closesCache = new Map<Currency, BundledClose[]>()

const BUNDLE_LOADERS: Record<Currency, () => unknown> = {
  AUD: () => require('@/assets/prices/aud.json'),
  CAD: () => require('@/assets/prices/cad.json'),
  CHF: () => require('@/assets/prices/chf.json'),
  EUR: () => require('@/assets/prices/eur.json'),
  GBP: () => require('@/assets/prices/gbp.json'),
  JPY: () => require('@/assets/prices/jpy.json'),
  USD: () => require('@/assets/prices/usd.json')
}

function loadPriceBundle(currency: Currency): PriceBundle {
  const cached = bundleCache.get(currency)
  if (cached) {
    return cached
  }
  const parsed = PriceBundleSchema.parse(BUNDLE_LOADERS[currency]())
  if (parsed.times.length !== parsed.prices.length) {
    throw new Error(`Price bundle length mismatch for ${currency}`)
  }
  bundleCache.set(currency, parsed)
  return parsed
}

function isUsablePrice(price: number | null | undefined): price is number {
  return typeof price === 'number' && Number.isFinite(price) && price >= 0
}

/**
 * Closest bundled close at or before `timestamp`.
 * Returns null if the timestamp is before the first row or after the last
 * (newer than the dataset — do not clamp to last close).
 */
function findClosestPrice(
  times: number[],
  prices: (number | null)[],
  timestamp: number
): number | null {
  if (times.length === 0 || prices.length !== times.length) {
    return null
  }
  const [first] = times
  const last = times.at(-1)
  if (first === undefined || last === undefined) {
    return null
  }
  if (timestamp < first || timestamp > last) {
    return null
  }

  let low = 0
  let high = times.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    const midTime = times[mid]
    if (midTime === timestamp) {
      const exact = prices[mid]
      return isUsablePrice(exact) ? exact : null
    }
    if (midTime < timestamp) {
      low = mid + 1
    } else {
      high = mid - 1
    }
  }

  if (high < 0) {
    return null
  }
  const closest = prices[high]
  return isUsablePrice(closest) ? closest : null
}

function getLocalPriceAt(currency: Currency, timestamp: number): number | null {
  const bundle = loadPriceBundle(currency)
  return findClosestPrice(bundle.times, bundle.prices, timestamp)
}

function getLocalPriceSeries(
  currency: Currency
): { price: number; time: number }[] {
  const bundle = loadPriceBundle(currency)
  const series: { price: number; time: number }[] = []
  for (const [index, time] of bundle.times.entries()) {
    const price = bundle.prices[index]
    if (isUsablePrice(price)) {
      series.push({ price, time })
    }
  }
  return series
}

// Rows are UTC days. A local date on the same calendar day formats as that
// day in every time zone.
function getCalendarDay(timestamp: number) {
  const date = new Date(timestamp * MS_PER_SECOND)
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

function getLocalPriceCoverage(
  currency: Currency
): { first: Date; last: Date } | null {
  const series = getLocalPriceSeries(currency)
  const first = series.at(0)
  const last = series.at(-1)
  if (first === undefined || last === undefined) {
    return null
  }
  return {
    first: getCalendarDay(first.time),
    last: getCalendarDay(last.time)
  }
}

/** Every bundled timestamp, including days whose close is missing. */
function getLocalPriceCloses(currency: Currency) {
  const cached = closesCache.get(currency)
  if (cached) {
    return cached
  }
  const bundle = loadPriceBundle(currency)
  const closes = bundle.times.map((time, index) => {
    const price = bundle.prices[index]
    return { price: isUsablePrice(price) ? price : null, time }
  })
  closesCache.set(currency, closes)
  return closes
}

function getLocalLatestPrice(currency: Currency): number | null {
  const bundle = loadPriceBundle(currency)
  for (let index = bundle.prices.length - 1; index >= 0; index -= 1) {
    const price = bundle.prices[index]
    if (isUsablePrice(price)) {
      return price
    }
  }
  return null
}

function collectLocalPrices(getPrice: (currency: Currency) => number | null) {
  const prices: Partial<Record<Currency, number>> = {}
  for (const currency of FIAT_CURRENCIES) {
    const price = getPrice(currency)
    if (price !== null) {
      prices[currency] = price
    }
  }
  return prices
}

function getLocalLatestPrices() {
  return collectLocalPrices(getLocalLatestPrice)
}

/** Bundled close at or before `timestamp` for each currency that has one. */
function getLocalPricesAt(timestamp: number) {
  return collectLocalPrices((currency) => getLocalPriceAt(currency, timestamp))
}

export {
  findClosestPrice,
  getLocalLatestPrices,
  getLocalPriceAt,
  getLocalPriceCloses,
  getLocalPriceCoverage,
  getLocalPricesAt,
  getLocalPriceSeries,
  isUsablePrice
}
