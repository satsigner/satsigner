import { SATS_PER_BITCOIN } from '@/constants/btc'
import type { Currency, Prices } from '@/types/models/Blockchain'

type FiatKey = Exclude<Currency, 'AUD'>
type CurrencyKey = 'sats' | 'bitcoin' | FiatKey
// A fiat value is null when there is no price for that currency.
type CurrencyValues = Record<'sats' | 'bitcoin', number> &
  Record<FiatKey, number | null>

function toBitcoin(key: CurrencyKey, value: number, prices: Prices): number {
  if (key === 'sats') {
    return value / SATS_PER_BITCOIN
  }
  if (key === 'bitcoin') {
    return value
  }
  const price = prices[key]
  return price ? value / price : 0
}

function toFiat(btc: number, price: number | undefined): number | null {
  return price ? price * btc : null
}

/** Every value that matches `value` in `key`, which itself stays as typed. */
function convertCurrencies(
  key: CurrencyKey,
  value: number,
  prices: Prices
): CurrencyValues {
  const btc = toBitcoin(key, value, prices)
  return {
    CAD: toFiat(btc, prices.CAD),
    CHF: toFiat(btc, prices.CHF),
    EUR: toFiat(btc, prices.EUR),
    GBP: toFiat(btc, prices.GBP),
    JPY: toFiat(btc, prices.JPY),
    USD: toFiat(btc, prices.USD),
    bitcoin: btc,
    sats: Math.round(btc * SATS_PER_BITCOIN),
    [key]: value
  }
}

export { convertCurrencies }
export type { CurrencyKey, CurrencyValues, FiatKey }
