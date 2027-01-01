import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { NOSTR_RECENT_SEARCHES_MAX } from '@/constants/nostr'
import { mmkvStorage } from '@/storage/mmkv'
import type { NostrRecentUserSearch } from '@/types/models/Nostr'
import { omitKey } from '@/utils/object'

type RecentSearchInput = Omit<NostrRecentUserSearch, 'searchedAt'>

type NostrSearchState = {
  recentUsersByNpub: Record<string, NostrRecentUserSearch[]>
}

type NostrSearchAction = {
  addRecentUser: (identityNpub: string, user: RecentSearchInput) => void
  clearAll: () => void
  clearRecentUsers: (identityNpub: string) => void
  removeRecentUser: (identityNpub: string, targetPubkey: string) => void
}

const INITIAL_STATE: NostrSearchState = {
  recentUsersByNpub: {}
}

const useNostrSearchStore = create<NostrSearchState & NostrSearchAction>()(
  persist(
    (set) => ({
      ...INITIAL_STATE,
      addRecentUser: (identityNpub, user) => {
        if (!identityNpub) {
          return
        }
        const normalizedPubkey = user.pubkey.toLowerCase()
        const entry: NostrRecentUserSearch = {
          displayName: user.displayName,
          nip05: user.nip05,
          picture: user.picture,
          pubkey: normalizedPubkey,
          searchedAt: Date.now()
        }
        set((state) => {
          const existing = state.recentUsersByNpub[identityNpub] ?? []
          const deduped = existing.filter(
            (item) => item.pubkey.toLowerCase() !== normalizedPubkey
          )
          const next = [entry, ...deduped].slice(0, NOSTR_RECENT_SEARCHES_MAX)
          return {
            recentUsersByNpub: {
              ...state.recentUsersByNpub,
              [identityNpub]: next
            }
          }
        })
      },
      clearAll: () => {
        set(INITIAL_STATE)
      },
      clearRecentUsers: (identityNpub) => {
        set((state) => ({
          recentUsersByNpub: omitKey(state.recentUsersByNpub, identityNpub)
        }))
      },
      removeRecentUser: (identityNpub, targetPubkey) => {
        const normalized = targetPubkey.toLowerCase()
        set((state) => {
          const existing = state.recentUsersByNpub[identityNpub]
          if (!existing) {
            return state
          }
          const next = existing.filter(
            (item) => item.pubkey.toLowerCase() !== normalized
          )
          if (next.length === 0) {
            return {
              recentUsersByNpub: omitKey(state.recentUsersByNpub, identityNpub)
            }
          }
          return {
            recentUsersByNpub: {
              ...state.recentUsersByNpub,
              [identityNpub]: next
            }
          }
        })
      }
    }),
    {
      name: 'satsigner-nostr-search',
      storage: createJSONStorage(() => mmkvStorage)
    }
  )
)

export { useNostrSearchStore }
export type { RecentSearchInput }
