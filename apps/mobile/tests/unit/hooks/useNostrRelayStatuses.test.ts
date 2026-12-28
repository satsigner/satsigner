import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import {
  getConnectedRelayUrls,
  subscribeRelayPoolChanges
} from '@/api/nostrRelayHealth'
import { useNostrRelayStatuses } from '@/hooks/useNostrRelayStatuses'

const RELAY_A = 'wss://relay-a.example/'
const RELAY_B = 'wss://relay-b.example'

jest.mock<typeof import('@/api/nostrRelayHealth')>(
  '@/api/nostrRelayHealth',
  () => ({
    ...jest.requireActual('@/api/nostrRelayHealth'),
    getConnectedRelayUrls: jest.fn(() => []),
    subscribeRelayPoolChanges: jest.fn(() => jest.fn())
  })
)

const mountedTrees: ReactTestRenderer[] = []

async function renderStatuses(
  state: Parameters<typeof useNostrRelayStatuses>[1]
) {
  const result: { current: Record<string, string> } = { current: {} }
  function Harness() {
    result.current = useNostrRelayStatuses([RELAY_A, RELAY_B], state)
    return null
  }
  await act(() => {
    mountedTrees.push(create(createElement(Harness)))
  })
  return result
}

describe('useNostrRelayStatuses', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(getConnectedRelayUrls).mockReturnValue([])
  })

  afterEach(async () => {
    await act(() => {
      for (const tree of mountedTrees.splice(0)) {
        tree.unmount()
      }
    })
  })

  it('follows the pool when a relay connects later', async () => {
    const result = await renderStatuses({ isConnecting: false, isSyncOn: true })
    expect(result.current).toStrictEqual({
      [RELAY_A]: 'disconnected',
      [RELAY_B]: 'disconnected'
    })

    jest
      .mocked(getConnectedRelayUrls)
      .mockReturnValue(['wss://relay-a.example'])
    const [[onChange]] = jest.mocked(subscribeRelayPoolChanges).mock.calls
    await act(() => {
      onChange()
    })

    expect(result.current).toStrictEqual({
      [RELAY_A]: 'connected',
      [RELAY_B]: 'disconnected'
    })
  })

  it('shows relays that are not up yet as connecting while sync starts', async () => {
    jest
      .mocked(getConnectedRelayUrls)
      .mockReturnValue(['wss://relay-b.example'])
    const result = await renderStatuses({ isConnecting: true, isSyncOn: true })

    expect(result.current).toStrictEqual({
      [RELAY_A]: 'connecting',
      [RELAY_B]: 'connected'
    })
  })

  it('shows every relay as disconnected while sync is off', async () => {
    jest
      .mocked(getConnectedRelayUrls)
      .mockReturnValue(['wss://relay-b.example'])
    const result = await renderStatuses({
      isConnecting: false,
      isSyncOn: false
    })

    expect(Object.values(result.current)).toStrictEqual([
      'disconnected',
      'disconnected'
    ])
  })
})
