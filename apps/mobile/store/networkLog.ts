import { create } from 'zustand'

import type { NetworkLogEntry } from '@/types/models/NetworkLog'

type NetworkLogState = {
  /** Oldest first. */
  entries: NetworkLogEntry[]
}

type NetworkLogAction = {
  setEntries: (entries: NetworkLogEntry[]) => void
}

// Entries persist in their own encrypted file, one write each.
export const useNetworkLogStore = create<NetworkLogState & NetworkLogAction>()(
  (set) => ({
    entries: [],
    setEntries: (entries) => set({ entries })
  })
)
