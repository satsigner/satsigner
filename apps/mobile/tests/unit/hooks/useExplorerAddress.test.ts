import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { ElectrumUtxosRefusedError } from '@/api/electrumRefusal'
import { fetchExplorerAddressFromBackend } from '@/api/explorerAddress'
import { useExplorerAddress } from '@/hooks/useExplorerAddress'
import { useSettingsStore } from '@/store/settings'

jest.mock<typeof import('@/api/explorerAddress')>('@/api/explorerAddress')

jest.mock<Partial<typeof import('expo-router')>>('expo-router', () => ({
  useLocalSearchParams:
    (() => ({})) as unknown as typeof import('expo-router').useLocalSearchParams
}))

const ADDRESS = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'

const mountedTrees: ReactTestRenderer[] = []

async function settle() {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 10)
    })
  })
}

async function renderExplorerAddress() {
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } }
  })
  const result: { current: ReturnType<typeof useExplorerAddress> | null } = {
    current: null
  }
  function Harness() {
    result.current = useExplorerAddress(ADDRESS)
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

describe('useExplorerAddress', () => {
  beforeEach(() => {
    useSettingsStore.setState({ explorerNetwork: 'bitcoin' })
  })

  afterEach(() => {
    act(() => {
      for (const tree of mountedTrees.splice(0)) {
        tree.unmount()
      }
    })
  })

  it('shows a refusal right away instead of asking the server again', async () => {
    const refusal = new ElectrumUtxosRefusedError('electrum.example.com', {
      code: 1
    })
    const fetchFromBackend = jest
      .mocked(fetchExplorerAddressFromBackend)
      .mockRejectedValue(refusal)

    const result = await renderExplorerAddress()

    expect(result.current?.error).toBe(refusal)
    expect(result.current?.isLoading).toBe(false)
    expect(fetchFromBackend).toHaveBeenCalledTimes(1)
  })
})
