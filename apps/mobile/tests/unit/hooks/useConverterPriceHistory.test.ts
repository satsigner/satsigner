import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { MempoolOracle } from '@/api/blockchain'
import { getLocalPriceSeries } from '@/api/localPrices'
import { DEFAULT_FIAT_PRICE_API_URL } from '@/constants/fiatPriceApi'
import { SECONDS_PER_DAY, SECONDS_PER_HOUR } from '@/constants/time'
import { useConverterPriceHistory } from '@/hooks/useConverterPriceHistory'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import type { ConverterPriceChartInterval } from '@/types/ui/dashboard'

const LOCAL_SERIES = getLocalPriceSeries('USD')
const REMOTE_START = (LOCAL_SERIES.at(-1)?.time ?? 0) + 2 * SECONDS_PER_DAY
const REMOTE_SERIES = Array.from({ length: 30 }, (_, hour) => ({
  price: 50_000 + hour,
  time: REMOTE_START + hour * SECONDS_PER_HOUR
}))

const mountedTrees: ReactTestRenderer[] = []

async function settle() {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 10)
    })
  })
}

function createClient() {
  return new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } }
  })
}

async function renderPriceHistory(
  interval: ConverterPriceChartInterval,
  client = createClient()
) {
  const result: {
    current: ReturnType<typeof useConverterPriceHistory> | null
  } = { current: null }
  function Harness() {
    result.current = useConverterPriceHistory({
      fetchRemoteSeries: true,
      interval
    })
    return null
  }
  await act(async () => {
    mountedTrees.push(
      create(
        createElement(QueryClientProvider, { client }, createElement(Harness))
      )
    )
  })
  await settle()
  return result
}

describe('useConverterPriceHistory', () => {
  const getHistoricalPriceSeries = jest.spyOn(
    MempoolOracle.prototype,
    'getHistoricalPriceSeries'
  )

  beforeEach(() => {
    getHistoricalPriceSeries.mockReset().mockResolvedValue(REMOTE_SERIES)
    usePriceStore.setState({ btcPrice: 0, fiatCurrency: 'USD' })
    useSettingsStore.setState({
      fetchCurrentPrices: false,
      fetchHistoricalPrices: true,
      fetchHistoricalPricesFromNetwork: true,
      fiatPriceProvider: 'mempool'
    })
  })

  afterEach(() => {
    act(() => {
      for (const tree of mountedTrees.splice(0)) {
        tree.unmount()
      }
    })
  })

  it('stays on the bundled history without the network opt-in', async () => {
    useSettingsStore.setState({ fetchHistoricalPricesFromNetwork: false })

    const result = await renderPriceHistory('1D')

    expect(getHistoricalPriceSeries).not.toHaveBeenCalled()
    expect(result.current?.chart.source).toBe('local')
  })

  it('charts the hourly prices of the last day after the opt-in', async () => {
    const result = await renderPriceHistory('1D')

    expect(getHistoricalPriceSeries).toHaveBeenCalledTimes(1)
    expect(result.current?.chart.points).toStrictEqual(REMOTE_SERIES.slice(-25))
  })

  it('asks the new provider after a provider change', async () => {
    await renderPriceHistory('1D')

    act(() => {
      useSettingsStore.setState({
        fiatPriceApiUrl: 'https://prices.example.com',
        fiatPriceProvider: 'custom'
      })
    })
    await settle()

    const askedUrls = getHistoricalPriceSeries.mock.contexts.map(
      (oracle) => oracle.baseUrl
    )
    expect(askedUrls).toStrictEqual([
      DEFAULT_FIAT_PRICE_API_URL,
      'https://prices.example.com'
    ])
  })

  it('leaves the hourly prices out of the other intervals', async () => {
    const client = createClient()
    await renderPriceHistory('1D', client)
    const result = await renderPriceHistory('1M', client)

    expect(result.current?.chart.source).toBe('local')
    expect(result.current?.chart.points.at(-1)).toStrictEqual(
      LOCAL_SERIES.at(-1)
    )
  })
})
