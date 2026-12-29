import { formatNumber } from '@/utils/format'
import {
  formatCompactFiat,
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

describe('formatSpotPriceDisplay', () => {
  it('shows a dash while loading without a spot price', () => {
    expect(formatSpotPriceDisplay(true, 0)).toBe('--')
  })

  it('formats a positive spot price', () => {
    expect(formatSpotPriceDisplay(false, 1000)).toBe(formatNumber(1000, 0))
  })
})
