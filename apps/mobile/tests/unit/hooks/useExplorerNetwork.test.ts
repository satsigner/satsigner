import { createElement } from 'react'
import { act, create } from 'react-test-renderer'

import { useExplorerServer } from '@/hooks/useExplorerNetwork'
import { useBlockchainStore } from '@/store/blockchain'
import { useSettingsStore } from '@/store/settings'

const mockSearchParams = jest.fn<{ network?: string }, []>(() => ({}))

jest.mock<Partial<typeof import('expo-router')>>('expo-router', () => ({
  useLocalSearchParams: (() =>
    mockSearchParams()) as unknown as typeof import('expo-router').useLocalSearchParams
}))

function readExplorerServer() {
  const result: { current: ReturnType<typeof useExplorerServer> | null } = {
    current: null
  }
  function Harness() {
    result.current = useExplorerServer()
    return null
  }
  act(() => {
    create(createElement(Harness))
  })
  return result.current
}

function serverOf(network: 'bitcoin' | 'signet' | 'testnet') {
  return useBlockchainStore.getState().configs[network].server
}

describe('useExplorerServer', () => {
  beforeEach(() => {
    mockSearchParams.mockReturnValue({})
    useBlockchainStore.setState({ selectedNetwork: 'signet' })
    useSettingsStore.setState({ explorerNetwork: 'bitcoin' })
  })

  it('follows the Explorer toggle, not the network of the wallet', () => {
    expect(readExplorerServer()).toStrictEqual({
      network: 'bitcoin',
      server: serverOf('bitcoin')
    })

    useSettingsStore.setState({ explorerNetwork: 'signet' })
    useBlockchainStore.setState({ selectedNetwork: 'bitcoin' })

    expect(readExplorerServer()).toStrictEqual({
      network: 'signet',
      server: serverOf('signet')
    })
  })

  it('shows the network that the link was opened for', () => {
    mockSearchParams.mockReturnValue({ network: 'testnet' })

    expect(readExplorerServer()).toStrictEqual({
      network: 'testnet',
      server: serverOf('testnet')
    })
  })

  it('ignores a link network it does not know', () => {
    mockSearchParams.mockReturnValue({ network: 'litecoin' })

    expect(readExplorerServer()?.network).toBe('bitcoin')
  })
})
