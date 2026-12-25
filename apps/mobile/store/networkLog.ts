import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { StateStorage } from 'zustand/middleware'

import {
  NETWORK_LOG_FIELDS,
  NETWORK_LOG_MAX_ENTRIES
} from '@/constants/networkLog'
import { mmkvStorage } from '@/storage/mmkv'
import type {
  NetworkLogEntry,
  NetworkLogField
} from '@/types/models/NetworkLog'

type NetworkLogState = {
  enabled: boolean

  /** Oldest first. */
  entries: NetworkLogEntry[]
  visibleFields: NetworkLogField[]
}

type NetworkLogAction = {
  addEntry: (entry: NetworkLogEntry) => void
  setEnabled: (enabled: boolean) => void
  setEntries: (entries: NetworkLogEntry[]) => void
  setVisibleFields: (visibleFields: NetworkLogField[]) => void
  updateEntry: (entry: NetworkLogEntry) => void
}

// Every logged request runs this write, mostly with unchanged settings. A full
// disk must not turn a payment that went through into a failed one.
const settingsStorage: StateStorage = {
  ...mmkvStorage,
  setItem: (name, value) => {
    try {
      if (mmkvStorage.getItem(name) !== value) {
        mmkvStorage.setItem(name, value)
      }
    } catch {
      /* the setting still applies until the app closes */
    }
  }
}

export const useNetworkLogStore = create<NetworkLogState & NetworkLogAction>()(
  persist(
    (set) => ({
      addEntry: (entry) =>
        set((state) => ({
          entries: [
            ...state.entries.filter(
              ({ id }) => id > entry.id - NETWORK_LOG_MAX_ENTRIES
            ),
            entry
          ]
        })),
      enabled: true,
      entries: [],
      setEnabled: (enabled) => set({ enabled }),
      setEntries: (entries) => set({ entries }),
      setVisibleFields: (visibleFields) => set({ visibleFields }),
      updateEntry: (entry) =>
        set((state) => ({
          entries: state.entries.map((current) =>
            current.id === entry.id ? entry : current
          )
        })),
      visibleFields: [...NETWORK_LOG_FIELDS]
    }),
    {
      name: 'satsigner-network-log',

      // Entries live in their own encrypted file.
      partialize: (state) => ({
        enabled: state.enabled,
        visibleFields: state.visibleFields
      }),
      storage: createJSONStorage(() => settingsStorage)
    }
  )
)
