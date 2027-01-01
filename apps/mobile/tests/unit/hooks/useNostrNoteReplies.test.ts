import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { NostrAPI } from '@/api/nostr'
import {
  useNostrNoteReplies,
  useNostrNoteReplyPublish
} from '@/hooks/useNostrNoteReplies'
import { waitUntil } from '@/tests/utils/actWait'
import type { NostrFeedNoteLike, NostrFetchResult } from '@/types/models/Nostr'

jest.mock<Record<string, unknown>>('@/hooks/useServiceAccess', () => ({
  useServiceAccess: () => true
}))
jest.mock<Record<string, unknown>>('@/hooks/useNostrProfilesFetch', () => ({
  useNostrProfilesFetch: () => ({})
}))

const RELAYS = ['wss://relay.example']
const OWN_PUBKEYS: string[] = []

function reply(id: string, createdAt: number) {
  return {
    content: id,
    created_at: createdAt,
    id,
    kind: 1,
    pubkey: 'aa'.repeat(32),
    tags: []
  }
}

type Thread = {
  publish: ReturnType<typeof useNostrNoteReplyPublish>
  replies: ReturnType<typeof useNostrNoteReplies>
}

const mounted: ReactTestRenderer[] = []

async function openNote(client: QueryClient, eventId: string) {
  const result: { current: Thread | null } = { current: null }
  function Harness() {
    const replies = useNostrNoteReplies({
      enabled: true,
      eventId,
      ownPubkeys: OWN_PUBKEYS,
      relays: RELAYS
    })
    const publish = useNostrNoteReplyPublish({
      eventId,
      nsec: 'nsec1me',
      ownPubkeys: OWN_PUBKEYS,
      parentNote: { id: eventId, pubkey: 'author', tags: [] },
      relays: RELAYS
    })
    result.current = { publish, replies }
    return null
  }
  act(() => {
    mounted.push(
      create(
        createElement(QueryClientProvider, { client }, createElement(Harness))
      )
    )
  })
  await waitUntil(() => result.current?.replies.isLoading === false)
  return result
}

function shownIds(thread: { current: Thread | null }) {
  return thread.current?.replies.replies.map(({ id }) => id)
}

describe('useNostrNoteReplies', () => {
  const client = new QueryClient({
    defaultOptions: {
      mutations: { gcTime: Infinity },
      queries: { gcTime: Infinity, retry: false }
    }
  })
  const fetchReplies = jest.spyOn(NostrAPI.prototype, 'fetchNoteReplies')

  beforeEach(() => {
    jest.spyOn(NostrAPI.prototype, 'disconnect').mockReturnValue()
    jest
      .spyOn(NostrAPI.prototype, 'publishNote')
      .mockResolvedValue(reply('mine', 20))
    fetchReplies.mockReset()
  })

  afterEach(() => {
    act(() => {
      for (const tree of mounted.splice(0)) {
        tree.unmount()
      }
    })
    client.clear()
  })

  it('keeps the loaded replies when a refresh fails', async () => {
    fetchReplies.mockResolvedValueOnce({
      data: [reply('first', 10)],
      source: 'relay'
    })
    const thread = await openNote(client, 'note-refresh')
    fetchReplies.mockResolvedValueOnce({
      data: [],
      error: 'timeout',
      source: 'cache'
    })

    act(() => void thread.current?.replies.refetch())
    await waitUntil(() => thread.current?.replies.error === 'timeout')

    expect(shownIds(thread)).toStrictEqual(['first'])
  })

  it('keeps a reply published while a refresh that fails is running', async () => {
    fetchReplies.mockResolvedValueOnce({
      data: [reply('first', 10)],
      source: 'relay'
    })
    const thread = await openNote(client, 'note-publish-during-refresh')
    const refresh =
      Promise.withResolvers<NostrFetchResult<NostrFeedNoteLike[]>>()
    fetchReplies.mockReturnValueOnce(refresh.promise)

    act(() => void thread.current?.replies.refetch())
    act(() => thread.current?.publish.mutate('hello'))
    await waitUntil(() => shownIds(thread)?.length === 2)
    refresh.resolve({ data: [], error: 'timeout', source: 'cache' })
    await waitUntil(() => thread.current?.replies.error === 'timeout')

    expect(shownIds(thread)).toStrictEqual(['first', 'mine'])
  })

  it('keeps the load error after the user publishes a reply', async () => {
    fetchReplies.mockResolvedValueOnce({
      data: [],
      error: 'timeout',
      source: 'cache'
    })
    const thread = await openNote(client, 'note-publish')

    act(() => thread.current?.publish.mutate('hello'))
    await waitUntil(() => shownIds(thread)?.length === 1)

    expect(shownIds(thread)).toStrictEqual(['mine'])
    expect(thread.current?.replies.error).toBe('timeout')
  })
})
