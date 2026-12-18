import { MempoolOracle } from '@/api/blockchain'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import type { Prices } from '@/types/models/Blockchain'

const MEMPOOL_URL = 'https://mempool.space/api'

const SAMPLE_PRICES: Prices = {
  AUD: 150_000,
  CAD: 140_000,
  CHF: 90_000,
  EUR: 95_000,
  GBP: 80_000,
  JPY: 15_000_000,
  USD: 100_000
}

describe('price store fetchPrices', () => {
  beforeEach(() => {
    useSettingsStore.setState({ fetchCurrentPrices: true })
    usePriceStore.setState({ fiatCurrency: 'USD' })
    usePriceStore.getState().resetCurrentPrices()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('updates btcPrice from a successful response', async () => {
    jest.spyOn(MempoolOracle.prototype, 'getPrices').mockResolvedValue({
      ...SAMPLE_PRICES
    })

    await usePriceStore.getState().fetchPrices(MEMPOOL_URL)

    expect(usePriceStore.getState().btcPrice).toBe(100_000)
    expect(usePriceStore.getState().prices.USD).toBe(100_000)
  })

  it('does not throw or clear prices when the API resets the socket', async () => {
    const getPrices = jest
      .spyOn(MempoolOracle.prototype, 'getPrices')
      .mockResolvedValue({
        ...SAMPLE_PRICES
      })
    await usePriceStore.getState().fetchPrices(MEMPOOL_URL)

    getPrices.mockRejectedValue(
      new Error('fetch failed: java.net.SocketException: Connection reset')
    )

    await expect(
      usePriceStore.getState().fetchPrices(MEMPOOL_URL)
    ).resolves.toBeUndefined()

    expect(usePriceStore.getState().btcPrice).toBe(100_000)
    expect(usePriceStore.getState().prices.USD).toBe(100_000)
  })

  it('falls back to the last bundled close when there is no live price yet', async () => {
    jest
      .spyOn(MempoolOracle.prototype, 'getPrices')
      .mockRejectedValue(new Error('network down'))

    await usePriceStore.getState().fetchPrices(MEMPOOL_URL)

    expect(usePriceStore.getState().btcPrice).toBeGreaterThan(0)
    expect(usePriceStore.getState().priceSource).toBe('local')
  })

  it('preserves map source across currency switches including missing currency', async () => {
    jest.spyOn(MempoolOracle.prototype, 'getPrices').mockResolvedValue({
      ...SAMPLE_PRICES,
      CHF: 0
    })

    await usePriceStore.getState().fetchPrices(MEMPOOL_URL)
    expect(usePriceStore.getState().priceSource).toBe('remote')
    expect(usePriceStore.getState().priceProviderUrl).toBe(MEMPOOL_URL)

    usePriceStore.getState().setFiatCurrency('CHF')
    expect(usePriceStore.getState().btcPrice).toBe(0)
    expect(usePriceStore.getState().priceSource).toBe('none')

    usePriceStore.getState().setFiatCurrency('EUR')
    expect(usePriceStore.getState().btcPrice).toBe(95_000)
    expect(usePriceStore.getState().priceSource).toBe('remote')
    expect(usePriceStore.getState().priceProviderUrl).toBe(MEMPOOL_URL)
  })

  it('keeps the original provider url when a subsequent fetch fails', async () => {
    const getPrices = jest
      .spyOn(MempoolOracle.prototype, 'getPrices')
      .mockResolvedValue({ ...SAMPLE_PRICES })

    await usePriceStore.getState().fetchPrices(MEMPOOL_URL)
    expect(usePriceStore.getState().priceProviderUrl).toBe(MEMPOOL_URL)

    getPrices.mockRejectedValue(new Error('timeout'))
    await usePriceStore.getState().fetchPrices('https://custom.example.com/api')

    expect(usePriceStore.getState().btcPrice).toBe(100_000)
    expect(usePriceStore.getState().priceProviderUrl).toBe(MEMPOOL_URL)
  })

  it('keeps the fetch time with the price table a late fetch stored after prices were turned off', async () => {
    const getPrices = jest
      .spyOn(MempoolOracle.prototype, 'getPrices')
      .mockResolvedValue({ ...SAMPLE_PRICES })
    getPrices.mockImplementationOnce(() => {
      useSettingsStore.setState({ fetchCurrentPrices: false })
      return Promise.resolve({ ...SAMPLE_PRICES })
    })

    await usePriceStore.getState().fetchPrices(MEMPOOL_URL)
    const { priceFetchedAtSec } = usePriceStore.getState()
    expect(priceFetchedAtSec).not.toBeNull()

    usePriceStore.getState().setFiatCurrency('EUR')

    expect(usePriceStore.getState().btcPrice).toBe(0)
    expect(usePriceStore.getState().priceSource).toBe('none')
    expect(usePriceStore.getState().prices.EUR).toBe(95_000)
    expect(usePriceStore.getState().priceFetchedAtSec).toBe(priceFetchedAtSec)

    useSettingsStore.setState({ fetchCurrentPrices: true })
    await Promise.resolve()
  })
})
