import type { NDKEvent } from '@nostr-dev-kit/ndk'

import { fetchProfileCoalesced } from '@/api/nostrProfileFetcher'
import { collectFromRelays } from '@/api/nostrRelayCollect'
import {
  fetchSecondHopFollows,
  getSearchRelayUrls,
  searchNostrProfiles
} from '@/api/nostrSearch'
import { NOSTR_SEARCH_RELAYS } from '@/constants/nostr'
import { cacheProfile } from '@/db/nostrCache'

const mockQueryProfile = jest.fn()

jest.mock<Partial<typeof import('nostr-tools')>>('nostr-tools', () => ({
  nip05: {
    isNip05: (value?: string) =>
      typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
    queryProfile: (...args: unknown[]) => mockQueryProfile(...args)
  } as unknown as (typeof import('nostr-tools'))['nip05']
}))

jest.mock<typeof import('@/api/nostrRelayCollect')>(
  '@/api/nostrRelayCollect',
  () => ({
    collectFromRelays: jest.fn()
  })
)

jest.mock<typeof import('@/api/nostrProfileFetcher')>(
  '@/api/nostrProfileFetcher',
  () => ({
    fetchProfileCoalesced: jest.fn()
  })
)

jest.mock<typeof import('@/db/nostrCache')>('@/db/nostrCache', () => ({
  cacheProfile: jest.fn()
}))

const mockCollect = jest.mocked(collectFromRelays)
const mockFetchProfile = jest.mocked(fetchProfileCoalesced)
const mockCacheProfile = jest.mocked(cacheProfile)

const ALICE = 'a'.repeat(64)
const BOB = 'b'.repeat(64)
const CAROL = 'c'.repeat(64)

function fakeEvent(partial: {
  content?: string
  created_at?: number
  id?: string
  pubkey: string
  tags?: string[][]
}): NDKEvent {
  return {
    content: partial.content ?? '',
    created_at: partial.created_at ?? 100,
    id: partial.id ?? 'ev1',
    pubkey: partial.pubkey,
    tags: partial.tags ?? []
  } as unknown as NDKEvent
}

describe('nostrSearch api', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('returns only NIP-50 search relays so non-NIP-50 relays cannot short-circuit search', () => {
    const urls = getSearchRelayUrls()
    expect(urls).toStrictEqual(NOSTR_SEARCH_RELAYS)
    expect(new Set(urls).size).toBe(urls.length)
  })

  it('queries NIP-50 kind-0 metadata, keeps newest per pubkey, and caches profiles', async () => {
    mockCollect.mockResolvedValueOnce(
      new Set([
        fakeEvent({
          content: JSON.stringify({ display_name: 'Old Alice' }),
          created_at: 100,
          id: 'ev-old',
          pubkey: ALICE
        }),
        fakeEvent({
          content: JSON.stringify({
            display_name: 'New Alice',
            nip05: 'alice@example.com'
          }),
          created_at: 200,
          id: 'ev-new',
          pubkey: ALICE
        }),
        fakeEvent({
          content: 'not-json',
          created_at: 300,
          id: 'ev-bad',
          pubkey: BOB
        })
      ])
    )

    const results = await searchNostrProfiles('alice', ['wss://relay.damus.io'])

    expect(mockCollect).toHaveBeenCalledWith(
      NOSTR_SEARCH_RELAYS,
      expect.objectContaining({ kinds: [0], search: 'alice' })
    )
    expect(results).toHaveLength(1)
    expect(results[0].pubkey).toBe(ALICE)
    expect(results[0].profile?.displayName).toBe('New Alice')
    expect(mockCacheProfile).toHaveBeenCalledWith(
      ALICE,
      expect.objectContaining({ displayName: 'New Alice' }),
      'ev-new',
      200
    )
  })

  it('resolves NIP-05 queries outside the Web of Trust even when NIP-50 relays return nothing', async () => {
    mockQueryProfile.mockResolvedValueOnce({
      pubkey: CAROL,
      relays: ['wss://relay.damus.io']
    })
    mockCollect.mockResolvedValueOnce(new Set())
    mockFetchProfile.mockResolvedValueOnce({
      displayName: 'Carol',
      nip05: 'carol@example.com'
    })

    const results = await searchNostrProfiles('carol@example.com', [
      'wss://nos.lol'
    ])

    expect(mockQueryProfile).toHaveBeenCalledWith('carol@example.com')
    expect(mockFetchProfile).toHaveBeenCalledWith(CAROL, [
      'wss://relay.damus.io',
      'wss://nos.lol'
    ])
    expect(results).toStrictEqual([
      {
        profile: { displayName: 'Carol', nip05: 'carol@example.com' },
        pubkey: CAROL
      }
    ])
  })

  it('returns NIP-05 match even if NIP-50 relays throw', async () => {
    mockQueryProfile.mockResolvedValueOnce({ pubkey: CAROL })
    mockCollect.mockRejectedValueOnce(new Error('timeout'))
    mockFetchProfile.mockResolvedValueOnce(null)

    const results = await searchNostrProfiles('carol@example.com')

    expect(results).toStrictEqual([
      {
        profile: { nip05: 'carol@example.com' },
        pubkey: CAROL
      }
    ])
  })

  it('collects newest kind-3 follow list per author for 2-hop WoT', async () => {
    mockCollect.mockResolvedValueOnce(
      new Set([
        fakeEvent({
          created_at: 100,
          pubkey: ALICE,
          tags: [['p', BOB]]
        }),
        fakeEvent({
          created_at: 200,
          pubkey: ALICE,
          tags: [
            ['p', BOB],
            ['p', CAROL],
            ['p', 'invalid-pubkey']
          ]
        })
      ])
    )

    const map = await fetchSecondHopFollows([ALICE], ['wss://relay.damus.io'])

    expect(map.get(ALICE)).toStrictEqual([BOB, CAROL])
  })
})
