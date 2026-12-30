import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { NostrAPI } from '@/api/nostr'
import { useNostrFollowsFetch } from '@/hooks/useNostrFollowsFetch'

jest.mock<Record<string, unknown>>('@/hooks/useServiceAccess', () => ({
  useServiceAccess: () => true
}))

const followList = {
  kind3Found: true,
  pubkeys: ['ab'.repeat(32)]
}
const mountedTrees: ReactTestRenderer[] = []

function Harness() {
  useNostrFollowsFetch({
    enabled: true,
    npub: 'npub1test',
    relays: ['wss://relay.example']
  })
  return null
}

async function openScreen(client: QueryClient) {
  await act(async () => {
    mountedTrees.push(
      create(
        createElement(QueryClientProvider, { client }, createElement(Harness))
      )
    )
    await Promise.resolve()
  })
}

async function closeScreens() {
  await act(() => {
    for (const tree of mountedTrees.splice(0)) {
      tree.unmount()
    }
  })
}

describe('useNostrFollowsFetch', () => {
  afterEach(async () => {
    await closeScreens()
    jest.restoreAllMocks()
  })

  function createClient() {
    return new QueryClient({
      defaultOptions: { queries: { gcTime: Infinity, retry: false } }
    })
  }

  it('asks the relays again after a fetch that failed', async () => {
    const fetchFollows = jest
      .spyOn(NostrAPI.prototype, 'fetchKind3FollowingPubkeys')
      .mockResolvedValue({
        data: { ...followList, kind3Found: false },
        error: 'timeout',
        source: 'cache'
      })
    const client = createClient()

    await openScreen(client)
    await closeScreens()
    await openScreen(client)

    expect(fetchFollows).toHaveBeenCalledTimes(2)
  })

  it('keeps a list the relays answered with', async () => {
    const fetchFollows = jest
      .spyOn(NostrAPI.prototype, 'fetchKind3FollowingPubkeys')
      .mockResolvedValue({ data: followList, source: 'relay' })
    const client = createClient()

    await openScreen(client)
    await closeScreens()
    await openScreen(client)

    expect(fetchFollows).toHaveBeenCalledTimes(1)
  })
})
