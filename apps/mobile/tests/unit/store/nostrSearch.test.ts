import { NOSTR_RECENT_SEARCHES_MAX } from '@/constants/nostr'
import { useNostrSearchStore } from '@/store/nostrSearch'

const ID_A = 'npub1identitya'
const ID_B = 'npub1identityb'

describe('useNostrSearchStore', () => {
  beforeEach(() => {
    useNostrSearchStore.getState().clearAll()
  })

  it('adds, deduplicates, and orders recent users most-recent-first per identity', () => {
    const store = useNostrSearchStore.getState()
    store.addRecentUser(ID_A, {
      displayName: 'Alice',
      pubkey: 'a'.repeat(64)
    })
    store.addRecentUser(ID_A, {
      displayName: 'Bob',
      pubkey: 'b'.repeat(64)
    })
    store.addRecentUser(ID_A, {
      displayName: 'Alice Updated',
      pubkey: 'A'.repeat(64)
    })
    store.addRecentUser(ID_B, {
      displayName: 'Carol',
      pubkey: 'c'.repeat(64)
    })

    const recentsA = useNostrSearchStore.getState().recentUsersByNpub[ID_A]
    const recentsB = useNostrSearchStore.getState().recentUsersByNpub[ID_B]

    expect(recentsA).toHaveLength(2)
    expect(recentsA[0].pubkey).toBe('a'.repeat(64))
    expect(recentsA[0].displayName).toBe('Alice Updated')
    expect(recentsA[1].pubkey).toBe('b'.repeat(64))
    expect(recentsB).toHaveLength(1)
    expect(recentsB[0].pubkey).toBe('c'.repeat(64))
  })

  it('caps recent users at NOSTR_RECENT_SEARCHES_MAX', () => {
    const store = useNostrSearchStore.getState()
    for (let i = 0; i < NOSTR_RECENT_SEARCHES_MAX + 5; i += 1) {
      store.addRecentUser(ID_A, {
        displayName: `User ${i}`,
        pubkey: i.toString(16).padStart(64, '0')
      })
    }

    const recents = useNostrSearchStore.getState().recentUsersByNpub[ID_A]
    expect(recents).toHaveLength(NOSTR_RECENT_SEARCHES_MAX)
    expect(recents[0].displayName).toBe(`User ${NOSTR_RECENT_SEARCHES_MAX + 4}`)
  })

  it('removes individual entries and clears per identity', () => {
    const store = useNostrSearchStore.getState()
    store.addRecentUser(ID_A, { displayName: 'Alice', pubkey: 'a'.repeat(64) })
    store.addRecentUser(ID_A, { displayName: 'Bob', pubkey: 'b'.repeat(64) })
    store.addRecentUser(ID_B, { displayName: 'Carol', pubkey: 'c'.repeat(64) })

    store.removeRecentUser(ID_A, 'a'.repeat(64))
    expect(useNostrSearchStore.getState().recentUsersByNpub[ID_A]).toHaveLength(
      1
    )

    store.clearRecentUsers(ID_A)
    expect(
      useNostrSearchStore.getState().recentUsersByNpub[ID_A]
    ).toBeUndefined()
    expect(useNostrSearchStore.getState().recentUsersByNpub[ID_B]).toHaveLength(
      1
    )
  })
})
