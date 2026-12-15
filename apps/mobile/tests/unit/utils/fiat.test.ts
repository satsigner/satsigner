import {
  fiatToSats,
  isHistoricalFiatAvailable,
  missingHistoricalFiatData,
  normalizeFiatPriceApiUrl,
  resolveFiatModeSats,
  satsToFiat
} from '@/utils/fiat'
import { buildReceiveQrUri, parseReceiveAmountSats } from '@/utils/receiveQrUri'

describe('resolveFiatModeSats', () => {
  it('keeps the exact sats when the fiat only came from toggling', () => {
    expect(resolveFiatModeSats('12346', '12.35', 100_000)).toBe('12346')
  })

  it('converts the fiat again when the price changed after it was entered', () => {
    expect(resolveFiatModeSats('10100', '10.10', 101_000)).toBe('10000')
  })

  it('keeps the receive QR amount in sync with a price update before leaving fiat mode', () => {
    const effectiveSats = resolveFiatModeSats('10100', '10.10', 101_000)
    const uri = buildReceiveQrUri({
      amountSats: parseReceiveAmountSats(effectiveSats),
      includeBitcoinPrefix: true,
      includeLabel: false,
      includePayjoin: false,
      localAddress: 'bc1qexample',
      localAddressQR: 'bitcoin:bc1qexample',
      payjoinEnabled: false
    })
    expect(uri).toBe('bitcoin:bc1qexample?amount=0.0001')
  })

  it('converts an edited fiat amount', () => {
    expect(resolveFiatModeSats('12345', '20', 100_000)).toBe('20000')
  })

  it('keeps the sats when the price is unknown', () => {
    expect(resolveFiatModeSats('12345', '20', 0)).toBe('12345')
  })

  it('clears the sats when the fiat amount is empty', () => {
    expect(resolveFiatModeSats('', '', 100_000)).toBe('')
  })
})

describe('satsToFiat', () => {
  it('converts sats at the given bitcoin price', () => {
    expect(satsToFiat(50_000_000, 60_000, true)).toBe(30_000)
  })

  it('is 0 when fiat prices are disabled', () => {
    expect(satsToFiat(50_000_000, 60_000, false)).toBe(0)
  })

  it('is 0 for non-positive or invalid amounts and prices', () => {
    expect(satsToFiat(0, 60_000, true)).toBe(0)
    expect(satsToFiat(-1, 60_000, true)).toBe(0)
    expect(satsToFiat(Number.NaN, 60_000, true)).toBe(0)
    expect(satsToFiat(1000, 0, true)).toBe(0)
  })
})

describe('fiatToSats', () => {
  it('converts fiat at the given bitcoin price', () => {
    expect(fiatToSats(30_000, 60_000)).toBe(50_000_000)
  })

  it('rounds to the nearest sat', () => {
    expect(fiatToSats(0.01, 60_000)).toBe(17)
  })

  it('round-trips with satsToFiat', () => {
    expect(fiatToSats(satsToFiat(123_456, 60_000, true), 60_000)).toBe(123_456)
  })

  it('is 0 for non-positive or invalid amounts and prices', () => {
    expect(fiatToSats(0, 60_000)).toBe(0)
    expect(fiatToSats(-1, 60_000)).toBe(0)
    expect(fiatToSats(Number.NaN, 60_000)).toBe(0)
    expect(fiatToSats(10, 0)).toBe(0)
    expect(fiatToSats(10, Number.NaN)).toBe(0)
  })
})

describe('normalizeFiatPriceApiUrl', () => {
  it('trims surrounding whitespace', () => {
    expect(normalizeFiatPriceApiUrl('  https://example.com  ')).toBe(
      'https://example.com'
    )
  })

  it('strips trailing slashes', () => {
    expect(normalizeFiatPriceApiUrl('https://example.com///')).toBe(
      'https://example.com'
    )
  })

  it('returns an empty string for blank input', () => {
    expect(normalizeFiatPriceApiUrl('   ')).toBe('')
  })
})

describe('missingHistoricalFiatData', () => {
  it('asks for current prices first', () => {
    expect(
      missingHistoricalFiatData({
        fetchCurrentPrices: false,
        fetchHistoricalPrices: false
      })
    ).toBe('currentPrices')
  })

  it('asks for historical prices when only current prices are on', () => {
    expect(
      missingHistoricalFiatData({
        fetchCurrentPrices: true,
        fetchHistoricalPrices: false
      })
    ).toBe('historicalPrices')
  })

  it('is null when both are on', () => {
    expect(
      missingHistoricalFiatData({
        fetchCurrentPrices: true,
        fetchHistoricalPrices: true
      })
    ).toBeNull()
  })
})

describe('isHistoricalFiatAvailable', () => {
  it('needs both current and historical prices', () => {
    expect(
      isHistoricalFiatAvailable({
        fetchCurrentPrices: true,
        fetchHistoricalPrices: true
      })
    ).toBe(true)
    expect(
      isHistoricalFiatAvailable({
        fetchCurrentPrices: false,
        fetchHistoricalPrices: true
      })
    ).toBe(false)
    expect(
      isHistoricalFiatAvailable({
        fetchCurrentPrices: true,
        fetchHistoricalPrices: false
      })
    ).toBe(false)
  })
})
