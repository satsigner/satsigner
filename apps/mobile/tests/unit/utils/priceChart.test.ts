import { formatNumber } from '@/utils/format'
import {
  formatCompactFiat,
  formatPriceAxisDate,
  formatPriceAxisValue,
  formatSpotPriceDisplay,
  priceDomainFromData,
  toPriceChartPoints
} from '@/utils/priceChart'

describe('priceDomainFromData', () => {
  it('returns undefined for empty data', () => {
    expect(priceDomainFromData([])).toBeUndefined()
  })

  it('pads the y domain around priced points', () => {
    expect(
      priceDomainFromData([
        { price: 100, x: 1 },
        { price: 200, x: 2 }
      ])
    ).toStrictEqual({
      x: [1, 2],
      y: [90, 210]
    })
  })

  it('fits prices below 1 in the log scale', () => {
    const points = toPriceChartPoints(
      [
        { price: 0.1, time: 1 },
        { price: 1, time: 2 },
        { price: 1000, time: 3 }
      ],
      true
    )

    const domain = priceDomainFromData(points, true)

    expect(domain?.y[0]).toBeCloseTo(-1.4)
    expect(domain?.y[1]).toBeCloseTo(3.4)
  })
})

describe('formatCompactFiat', () => {
  it('formats thousands and millions', () => {
    expect(formatCompactFiat(1500)).toBe('1.5k')
    expect(formatCompactFiat(1_500_000)).toBe('1.5M')
  })
})

describe('formatPriceAxisDate', () => {
  const noon = Date.UTC(2026, 11, 20, 12) / 1000
  const halfYearLater = Date.UTC(2027, 5, 20, 12) / 1000

  it('tells apart the ticks of a period', () => {
    expect(formatPriceAxisDate(noon, 1)).not.toBe(
      formatPriceAxisDate(noon + 6 * 3600, 1)
    )
    expect(formatPriceAxisDate(noon, 9)).not.toBe(
      formatPriceAxisDate(noon + 86_400, 9)
    )
    expect(formatPriceAxisDate(halfYearLater, 5 * 365)).not.toBe(
      formatPriceAxisDate(halfYearLater + 180 * 86_400, 5 * 365)
    )
  })

  it('shows the same day for the hours of a longer period', () => {
    expect(formatPriceAxisDate(noon, 9)).toBe(formatPriceAxisDate(noon + 60, 9))
  })

  it('shows years for a longer history', () => {
    expect(formatPriceAxisDate(noon, 10 * 365)).toBe('2026')
  })
})

describe('formatPriceAxisValue', () => {
  it('tells apart the close prices of one day', () => {
    expect(formatPriceAxisValue(7_900_000, 1, false)).toBe('7.90M')
    expect(formatPriceAxisValue(7_950_000, 1, false)).toBe('7.95M')
    expect(formatPriceAxisValue(7_900_000, 365, false)).toBe('7.9M')
  })

  it('shows the price of a log scale tick', () => {
    expect(formatPriceAxisValue(4, 365, true)).toBe('10.0k')
    expect(formatPriceAxisValue(0, 6000, true)).toBe('1')
    expect(formatPriceAxisValue(-1, 6000, true)).toBe('0.10')
  })
})

describe('formatSpotPriceDisplay', () => {
  it('shows a dash while loading without a spot price', () => {
    expect(formatSpotPriceDisplay(true, 0)).toBe('--')
  })

  it('formats a positive spot price', () => {
    expect(formatSpotPriceDisplay(false, 1000)).toBe(formatNumber(1000, 0))
  })
})
