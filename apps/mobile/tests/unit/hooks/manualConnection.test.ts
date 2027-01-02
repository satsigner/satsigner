import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { useChainTip } from '@/hooks/useChainTip'
import { useFetchBitcoinPrice } from '@/hooks/useFetchBitcoinPrice'
import { useNetworkInfo } from '@/hooks/useNetworkInfo'
import useVerifyConnection from '@/hooks/useVerifyConnection'
import { isAutoConnection, useBlockchainStore } from '@/store/blockchain'
import { usePriceStore } from '@/store/price'
import type { Config, Network } from '@/types/settings/blockchain'

const mockFetchChainData = jest.fn(() => Promise.resolve(null))
const mockTest = jest.fn(() => Promise.resolve(true))
const mockFromUrl = jest.fn(() => {
  throw new Error('offline')
})

jest.mock<Partial<typeof import('@/api/explorerChain')>>(
  '@/api/explorerChain',
  () => ({
    fetchChainData: (() =>
      mockFetchChainData()) as unknown as typeof import('@/api/explorerChain').fetchChainData
  })
)
jest.mock<typeof import('@/api/electrum')>('@/api/electrum', () => ({
  __esModule: true,
  closeElectrumClientQuietly: jest.fn(),
  default: {
    fromUrl: () => mockFromUrl(),
    test: () => mockTest()
  } as unknown as typeof import('@/api/electrum').default
}))
jest.mock<Partial<typeof import('@/api/explorerMempool')>>(
  '@/api/explorerMempool',
  () => ({ fetchBackendNextBlockFee: jest.fn(() => Promise.resolve(1)) })
)

jest.mock<Partial<typeof import('@react-native-community/netinfo')>>(
  '@react-native-community/netinfo',
  () => ({
    addEventListener: jest.fn(() => jest.fn()),
    fetch: jest.fn(() =>
      Promise.resolve({ isConnected: true })
    ) as unknown as typeof import('@react-native-community/netinfo').fetch
  })
)

const NETWORKS: Network[] = ['bitcoin', 'testnet', 'signet']
const mockFetchPrices = jest.fn(() => Promise.resolve())
const mountedTrees: ReactTestRenderer[] = []

function setConnectionMode(
  connectionMode: Config['connectionMode'],
  networks = NETWORKS
) {
  const { configs, updateConfig } = useBlockchainStore.getState()
  for (const network of networks) {
    updateConfig(network, { ...configs[network].config, connectionMode })
  }
}

function settle() {
  return act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 10)
    })
  })
}

async function renderHook<T>(useHook: () => T) {
  const result: { current: T | null } = { current: null }
  const client = new QueryClient()
  function Harness() {
    result.current = useHook()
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

describe('manual connection mode', () => {
  const originalFetch = globalThis.fetch
  const mockFetch = jest.fn(() => Promise.reject(new Error('offline')))

  beforeEach(() => {
    jest.clearAllMocks()
    globalThis.fetch = mockFetch as unknown as typeof fetch
    useBlockchainStore.setState({ selectedNetwork: 'bitcoin' })
    usePriceStore.setState({ fetchPrices: mockFetchPrices })
  })

  afterEach(async () => {
    await act(async () => {
      for (const tree of mountedTrees.splice(0)) {
        tree.unmount()
      }
    })
    globalThis.fetch = originalFetch
    setConnectionMode('auto')
  })

  it('tests the server in auto mode only', async () => {
    setConnectionMode('manual')
    await renderHook(useVerifyConnection)
    expect(mockTest).not.toHaveBeenCalled()

    setConnectionMode('auto')
    await renderHook(useVerifyConnection)
    expect(mockTest.mock.calls.length).toBeGreaterThan(0)
  })

  it('loads the tip and fee only when asked', async () => {
    setConnectionMode('manual')
    const result = await renderHook(useNetworkInfo)
    expect(mockFromUrl).not.toHaveBeenCalled()
    expect(mockFetch).not.toHaveBeenCalled()

    await act(async () => {
      await result.current?.refetchNetworkInfo()
    })
    expect(mockFromUrl).toHaveBeenCalledTimes(1)
  })

  it('loads the chain tip only when asked', async () => {
    setConnectionMode('manual')
    const result = await renderHook(useChainTip)
    expect(mockFetchChainData).not.toHaveBeenCalled()

    await act(async () => {
      await result.current?.refetchTip()
    })
    expect(mockFetchChainData).toHaveBeenCalledTimes(1)
  })

  it('fetches prices in auto mode only', async () => {
    setConnectionMode('manual')
    await renderHook(useFetchBitcoinPrice)
    expect(mockFetchPrices).not.toHaveBeenCalled()

    setConnectionMode('auto')
    await renderHook(useFetchBitcoinPrice)
    expect(mockFetchPrices.mock.calls.length).toBeGreaterThan(0)
  })

  it('follows the mode of each network', () => {
    setConnectionMode('manual', ['signet'])
    expect(isAutoConnection('bitcoin')).toBe(true)
    expect(isAutoConnection('signet')).toBe(false)
    useBlockchainStore.setState({ selectedNetwork: 'signet' })
    expect(isAutoConnection()).toBe(false)
  })
})
