import { SECONDS_PER_DAY } from '@/constants/time'
import {
  buildPriceChartData,
  CONVERTER_CHART_INTERVALS,
  CONVERTER_DASHBOARD_CHART_INTERVALS,
  downsamplePriceSeries,
  getChartPeriodLabel,
  getIntervalCutoffSec,
  mergeSeriesWithRemoteSpot,
  sliceSeriesByInterval
} from '@/utils/converterPriceChart'

function makeDailySeries(startSec: number, days: number, startPrice = 1000) {
  return Array.from({ length: days }, (_, index) => ({
    price: startPrice + index * 10,
    time: startSec + index * SECONDS_PER_DAY
  }))
}

describe('converterPriceChart', () => {
  it('exposes the full set of intervals for the dedicated chart page', () => {
    expect(CONVERTER_CHART_INTERVALS).toStrictEqual([
      '1D',
      '1M',
      'YTD',
      '1Y',
      '5Y',
      '10Y',
      'MAX'
    ])
    expect(CONVERTER_DASHBOARD_CHART_INTERVALS).toContain('1D')
    expect(CONVERTER_DASHBOARD_CHART_INTERVALS).toContain('1M')
    expect(CONVERTER_DASHBOARD_CHART_INTERVALS).toContain('YTD')
    expect(CONVERTER_DASHBOARD_CHART_INTERVALS).toContain('1Y')
    expect(CONVERTER_DASHBOARD_CHART_INTERVALS).toContain('5Y')
    expect(CONVERTER_DASHBOARD_CHART_INTERVALS).toContain('MAX')
  })

  it('computes UTC Jan 1 cutoff for YTD and null for MAX', () => {
    const mid2026 = Math.floor(Date.UTC(2026, 6, 15) / 1000)
    const jan1_2026 = Math.floor(Date.UTC(2026, 0, 1) / 1000)

    expect(getIntervalCutoffSec('YTD', mid2026)).toBe(jan1_2026)
    expect(getIntervalCutoffSec('MAX', mid2026)).toBeNull()
    expect(getIntervalCutoffSec('1D', mid2026)).toBe(mid2026 - SECONDS_PER_DAY)
    expect(getIntervalCutoffSec('1M', mid2026)).toBe(
      mid2026 - 30 * SECONDS_PER_DAY
    )
    expect(getIntervalCutoffSec('1Y', mid2026)).toBe(
      mid2026 - 365 * SECONDS_PER_DAY
    )
    expect(getIntervalCutoffSec('5Y', mid2026)).toBe(
      mid2026 - 5 * 365 * SECONDS_PER_DAY
    )
    expect(getIntervalCutoffSec('10Y', mid2026)).toBe(
      mid2026 - 10 * 365 * SECONDS_PER_DAY
    )
  })

  it('slices series cleanly for every interval including 1D fallback on daily data', () => {
    const startSec = Math.floor(Date.UTC(2015, 0, 1) / 1000)
    const series = makeDailySeries(startSec, 4000)

    expect(sliceSeriesByInterval(series, 'MAX')).toHaveLength(4000)
    expect(sliceSeriesByInterval(series, '10Y')).toHaveLength(3651)
    expect(sliceSeriesByInterval(series, '5Y')).toHaveLength(1826)
    expect(sliceSeriesByInterval(series, '1Y')).toHaveLength(366)
    expect(sliceSeriesByInterval(series, '1M')).toHaveLength(31)
    expect(sliceSeriesByInterval(series, '1D')).toHaveLength(2)

    const ytd = sliceSeriesByInterval(series, 'YTD')
    const latestYear = new Date(
      (series.at(-1)?.time ?? 0) * 1000
    ).getUTCFullYear()
    expect(new Date(ytd[0].time * 1000).getUTCFullYear()).toBe(latestYear)
  })

  it('downsamples long series while preserving first and last points', () => {
    const series = makeDailySeries(1_500_000_000, 2000)
    const reduced = downsamplePriceSeries(series, 200)

    expect(reduced).toHaveLength(200)
    expect(reduced[0]).toStrictEqual(series[0])
    expect(reduced.at(-1)).toStrictEqual(series.at(-1))
  })

  it('merges remote hourly series with local daily series and orders by time', () => {
    const day1 = 1_700_000_000
    const day2 = day1 + SECONDS_PER_DAY
    const localSeries = [
      { price: 90_000, time: day1 },
      { price: 91_000, time: day2 }
    ]
    const remoteSeries = [
      { price: 91_200, time: day2 + 3600 },
      { price: 91_500, time: day2 + 7200 }
    ]

    const merged = mergeSeriesWithRemoteSpot({
      btcPrice: 91_600,
      fetchCurrentPrices: true,
      fetchHistoricalPrices: true,
      localSeries,
      priceFetchedAtSec: day2 + 7500,
      priceSource: 'remote',
      remoteSeries
    })

    expect(merged).toHaveLength(4)
    expect(merged.map((p) => p.price)).toStrictEqual([
      90_000, 91_000, 91_200, 91_500
    ])
  })

  it('leaves out rows without a price for the currency', () => {
    const merged = mergeSeriesWithRemoteSpot({
      btcPrice: 0,
      fetchCurrentPrices: false,
      fetchHistoricalPrices: true,
      localSeries: [],
      priceFetchedAtSec: null,
      priceSource: 'none',
      remoteSeries: [
        { price: 7_900_000, time: 100 },
        { price: -1, time: 200 },
        { price: 0, time: 300 },
        { price: 7_950_000, time: 400 }
      ]
    })

    expect(merged.map((point) => point.time)).toStrictEqual([100, 400])
  })

  it('labels the change with the real period when older prices stand in', () => {
    const lastClose = Math.floor(Date.UTC(2026, 11, 20) / 1000)
    const base = {
      btcPrice: 95_000,
      fetchCurrentPrices: true,
      fetchHistoricalPrices: true,
      interval: '1D' as const,
      localSeries: makeDailySeries(lastClose - SECONDS_PER_DAY, 2),
      priceSource: 'remote' as const,
      remoteProviderLabel: 'Mempool'
    }

    const recent = buildPriceChartData({
      ...base,
      priceFetchedAtSec: lastClose + SECONDS_PER_DAY
    })
    const stale = buildPriceChartData({
      ...base,
      priceFetchedAtSec: lastClose + 9 * SECONDS_PER_DAY
    })

    expect(getChartPeriodLabel(recent)).toBe('1D')
    expect(getChartPeriodLabel(stale)).toBe('9d')
  })

  it('names only the provider when its prices fill the whole period', () => {
    const lastClose = Math.floor(Date.UTC(2026, 11, 20) / 1000)
    const remoteStart = lastClose + 2 * SECONDS_PER_DAY
    const base = {
      btcPrice: 0,
      fetchCurrentPrices: false,
      fetchHistoricalPrices: true,
      localSeries: makeDailySeries(lastClose - 40 * SECONDS_PER_DAY, 41),
      priceFetchedAtSec: null,
      priceSource: 'none' as const,
      remoteProviderLabel: 'Mempool',
      remoteSeries: Array.from({ length: 30 }, (_, hour) => ({
        price: 50_000 + hour,
        time: remoteStart + hour * 3600
      }))
    }

    expect(buildPriceChartData({ ...base, interval: '1D' }).sourceLabel).toBe(
      'Mempool'
    )
    expect(buildPriceChartData({ ...base, interval: '1M' }).sourceLabel).toBe(
      'Mempool + Local'
    )
  })

  it('computes min, max, and change from the full selected window before downsampling', () => {
    const startSec = Math.floor(Date.UTC(2020, 0, 1) / 1000)
    const series = makeDailySeries(startSec, 500, 10_000)
    series[123] = { price: 1_000_000, time: series[123].time }

    const chart = buildPriceChartData({
      btcPrice: 0,
      fetchCurrentPrices: false,
      fetchHistoricalPrices: true,
      interval: 'MAX',
      localSeries: series,
      maxPoints: 50,
      priceFetchedAtSec: null,
      priceSource: 'none',
      remoteProviderLabel: 'Mempool'
    })

    expect(chart.interval).toBe('MAX')
    expect(chart.maxPrice).toBe(1_000_000)
    expect(chart.minPrice).toBe(10_000)
    expect(chart.points).toHaveLength(50)
  })
})
