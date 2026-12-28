import { formatDate } from '@/utils/format'
import { halvingDateLabel } from '@/utils/halvingDate'

const NOW = new Date('2026-01-01T12:00:00Z')

describe('halvingDateLabel', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('shows the known date of a mainnet halving', () => {
    expect(halvingDateLabel(1, 900_000, 'bitcoin')).toBe(
      formatDate('2012-11-28')
    )
  })

  it('does not use mainnet dates on another network', () => {
    expect(halvingDateLabel(1, 336_000, 'signet')).toBe('--')
  })

  it('estimates a halving that has not happened yet', () => {
    const oneDayOfBlocks = 144
    expect(halvingDateLabel(2, 420_000 - oneDayOfBlocks, 'signet')).toBe(
      `~${formatDate(new Date('2026-01-02T12:00:00Z'))}`
    )
  })

  it('has no estimate without a block height', () => {
    expect(halvingDateLabel(5, null, 'bitcoin')).toBe('--')
  })
})
