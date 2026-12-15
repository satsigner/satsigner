import { SATS_PER_BITCOIN } from '@/constants/btc'

/**
 * Fiat value of `sats` at `btcPrice` (price of one bitcoin in the fiat
 * currency). Returns 0 when fiat prices are disabled, the amount is not
 * positive or the price is unknown.
 */
export function satsToFiat(sats: number, btcPrice: number, enabled: boolean) {
  if (!enabled || !(sats > 0) || !(btcPrice > 0)) {
    return 0
  }
  return (sats / SATS_PER_BITCOIN) * btcPrice
}

/**
 * Sats worth `fiat` at `btcPrice`, rounded to the nearest sat. Returns 0 when
 * the amount is not positive or the price is unknown.
 */
export function fiatToSats(fiat: number, btcPrice: number) {
  if (!(fiat > 0) || !(btcPrice > 0)) {
    return 0
  }
  return Math.round((fiat / btcPrice) * SATS_PER_BITCOIN)
}

/**
 * Effective sats amount while in fiat mode (used for live QR/Payjoin output
 * and when switching back to sats). A fiat value that still matches the sats
 * at this price only came from toggling the display, so the exact sats stay;
 * otherwise the fiat amount was edited or repriced and wins.
 */
export function resolveFiatModeSats(
  sats: string,
  fiat: string,
  btcPrice: number
) {
  if (!(btcPrice > 0)) {
    return sats
  }
  const fiatFromSats = satsToFiat(Number(sats), btcPrice, true)
  if (fiatFromSats > 0 && fiatFromSats.toFixed(2) === fiat) {
    return sats
  }
  const converted = fiatToSats(Number(fiat), btcPrice)
  return converted > 0 ? converted.toString() : ''
}

export function normalizeFiatPriceApiUrl(url: string) {
  return url.trim().replace(/\/+$/, '')
}

type FiatPriceFetching = {
  fetchCurrentPrices: boolean
  fetchHistoricalPrices: boolean
}

export function missingHistoricalFiatData({
  fetchCurrentPrices,
  fetchHistoricalPrices
}: FiatPriceFetching) {
  if (!fetchCurrentPrices) {
    return 'currentPrices'
  }
  if (!fetchHistoricalPrices) {
    return 'historicalPrices'
  }
  return null
}

export function isHistoricalFiatAvailable(fetching: FiatPriceFetching) {
  return missingHistoricalFiatData(fetching) === null
}
