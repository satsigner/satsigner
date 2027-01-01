import type { NDKEvent } from '@nostr-dev-kit/ndk'

import { collectFromRelays } from '@/api/nostrRelayCollect'
import {
  fetchSecondHopFollows,
  getSearchRelayUrls,
  searchNostrProfiles
} from '@/api/nostrSearch'
import { NOSTR_SEARCH_RELAYS } from '@/constants/nostr'
import { cacheProfile } from '@/db/nostrCache'

jest.mock<typeof import('@/api/nostrRelayCollect')>(
  '@/api/nostrRelayCollect',
  () => ({
    collectFromRelays: jest.fn()
  })
)

jest.mock<typeof import('@/db/nostrCache')>('@/db/nostrCache', () => ({
  cacheProfile: jest.fn()
}))

const mockCollect = jest.mocked(collectFromRelays)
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

  it('merges and deduplicates NIP-50 search relays with identity relays', () => {
    const urls = getSearchRelayUrls([
      NOSTR_SEARCH_RELAYS[0],
      'wss://relay.damus.io'
    ])
    expect(urls.slice(0, NOSTR_SEARCH_RELAYS.length)).toStrictEqual(
      NOSTR_SEARCH_RELAYS
    )
    expect(urls).toContain('wss://relay.damus.io')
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
      expect.arrayContaining([...NOSTR_SEARCH_RELAYS, 'wss://relay.damus.io']),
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
