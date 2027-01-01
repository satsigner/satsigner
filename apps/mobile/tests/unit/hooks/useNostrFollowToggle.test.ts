import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { NostrAPI } from '@/api/nostr'
import { useNostrFollowToggle } from '@/hooks/useNostrFollowToggle'
import { waitOnce, waitUntil } from '@/tests/utils/actWait'
import type { NostrFetchResult, NostrFollowList } from '@/types/models/Nostr'

jest.mock<Record<string, unknown>>('@/hooks/useServiceAccess', () => ({
  useServiceAccess: () => true
}))

const FRIEND = 'aa'.repeat(32)
const TARGET_A = 'bb'.repeat(32)
const TARGET_B = 'cc'.repeat(32)
const RELAYS = ['wss://relay.example']
const OWNER = {
  createdAt: 1,
  npub: 'npub1owner',
  nsec: 'nsec1owner',
  relayConnected: true
}

type FollowToggle = ReturnType<typeof useNostrFollowToggle>
type Deferred<T> = {
  promise: Promise<T>
  reject: (error: Error) => void
  resolve: (value: T) => void
}

function createDeferred<T>(): Deferred<T> {
  return Promise.withResolvers<T>()
}

function followList(pubkeys: string[]): NostrFetchResult<NostrFollowList> {
  return { data: { kind3Found: true, pubkeys }, source: 'relay' }
}

const mounted: ReactTestRenderer[] = []

async function openContact(client: QueryClient, targetPubkeyHex: string) {
  const result: { current: FollowToggle | null } = { current: null }
  function Harness() {
    result.current = useNostrFollowToggle({
      owner: OWNER,
      relays: RELAYS,
      targetPubkeyHex
    })
    return null
  }
  act(() => {
    mounted.push(
      create(
        createElement(QueryClientProvider, { client }, createElement(Harness))
      )
    )
  })
  await waitUntil(() => result.current !== null)
  return result
}

async function followBoth(
  contactA: { current: FollowToggle | null },
  contactB: { current: FollowToggle | null }
) {
  await waitUntil(() => contactA.current?.canFollow === true)
  await waitUntil(() => contactB.current?.canFollow === true)
  act(() => contactA.current?.toggleFollow())
  await waitUntil(() => contactA.current?.isFollowing === true)
  act(() => contactB.current?.toggleFollow())
  await waitUntil(() => contactB.current?.isFollowing === true)
}

describe('useNostrFollowToggle', () => {
  const client = new QueryClient({
    defaultOptions: {
      mutations: { gcTime: Infinity },
      queries: { gcTime: Infinity, retry: false }
    }
  })
  const fetchFollows = jest.spyOn(
    NostrAPI.prototype,
    'fetchKind3FollowingPubkeys'
  )
  const publishFollow = jest.spyOn(NostrAPI.prototype, 'publishFollowUpdate')

  beforeEach(() => {
    jest.spyOn(NostrAPI.prototype, 'disconnect').mockReturnValue()
    fetchFollows.mockReset()
    publishFollow.mockReset()
  })

  afterEach(() => {
    act(() => {
      for (const tree of mounted.splice(0)) {
        tree.unmount()
      }
    })
    client.clear()
  })

  it('waits for the follow list before it lets the user follow', async () => {
    const list = createDeferred<NostrFetchResult<NostrFollowList>>()
    fetchFollows.mockReturnValue(list.promise)
    const contact = await openContact(client, FRIEND)

    expect(contact.current).toMatchObject({
      canFollow: false,
      isLoadingFollows: true
    })
    act(() => contact.current?.toggleFollow())
    await waitOnce()
    expect(publishFollow).not.toHaveBeenCalled()

    list.resolve(followList([FRIEND]))
    await waitUntil(() => contact.current?.canFollow === true)

    expect(contact.current).toMatchObject({
      canFollow: true,
      isFollowing: true,
      isLoadingFollows: false
    })
  })

  it('publishes a second follow only after the first one finished', async () => {
    const first = createDeferred<string[]>()
    fetchFollows.mockResolvedValue(followList([FRIEND]))
    publishFollow
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce([FRIEND, TARGET_A, TARGET_B])
    const contactA = await openContact(client, TARGET_A)
    const contactB = await openContact(client, TARGET_B)

    await followBoth(contactA, contactB)
    await waitOnce()
    expect(publishFollow).toHaveBeenCalledTimes(1)

    fetchFollows.mockResolvedValue(followList([FRIEND, TARGET_A]))
    first.resolve([FRIEND, TARGET_A])
    await waitUntil(() => publishFollow.mock.calls.length === 2)

    expect(publishFollow).toHaveBeenLastCalledWith(
      OWNER.npub,
      OWNER.nsec,
      { pubkey: TARGET_B, type: 'follow' },
      [FRIEND, TARGET_A]
    )
  })

  it('shows neither contact as followed when both updates fail', async () => {
    const first = createDeferred<string[]>()
    fetchFollows.mockResolvedValue(followList([FRIEND]))
    publishFollow
      .mockReturnValueOnce(first.promise)
      .mockRejectedValueOnce(new Error('offline'))
    const contactA = await openContact(client, TARGET_A)
    const contactB = await openContact(client, TARGET_B)

    await followBoth(contactA, contactB)
    first.reject(new Error('offline'))
    await waitUntil(
      () => publishFollow.mock.calls.length === 2 && client.isMutating() === 0
    )
    await waitUntil(() => client.isFetching() === 0)
    await waitOnce()

    expect(contactA.current?.isFollowing).toBe(false)
    expect(contactB.current?.isFollowing).toBe(false)
  })
})
