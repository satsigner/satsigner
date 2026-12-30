import { convertCurrencies } from '@/utils/currencyConversion'

const PRICES = { EUR: 13_897.2, USD: 16_217.7 }

describe('convertCurrencies', () => {
  it('converts bitcoin into sats and every currency with a price', () => {
    const values = convertCurrencies('bitcoin', 2, PRICES)

    expect(values.sats).toBe(200_000_000)
    expect(values.USD).toBeCloseTo(32_435.4)
    expect(values.EUR).toBeCloseTo(27_794.4)
  })

  it('has no value for a currency without a price', () => {
    const values = convertCurrencies('bitcoin', 1, { ...PRICES, JPY: 0 })

    expect(values.CHF).toBeNull()
    expect(values.JPY).toBeNull()
  })

  it('shows zero, not a missing price, when nothing is converted', () => {
    expect(convertCurrencies('sats', 0, PRICES).USD).toBe(0)
  })

  it('keeps the typed value and derives bitcoin from its price', () => {
    const values = convertCurrencies('USD', 16_217.7, PRICES)

    expect(values.USD).toBe(16_217.7)
    expect(values.bitcoin).toBeCloseTo(1)
    expect(values.sats).toBe(100_000_000)
  })
})
