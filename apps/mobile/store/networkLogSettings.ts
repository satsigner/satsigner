import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { NETWORK_LOG_FIELDS } from '@/constants/networkLog'
import { mmkvStorage } from '@/storage/mmkv'
import type { NetworkLogField } from '@/types/models/NetworkLog'

type NetworkLogSettingsState = {
  enabled: boolean
  visibleFields: NetworkLogField[]
}

type NetworkLogSettingsAction = {
  setEnabled: (enabled: boolean) => void
  setVisibleFields: (visibleFields: NetworkLogField[]) => void
}

export const useNetworkLogSettingsStore = create<
  NetworkLogSettingsState & NetworkLogSettingsAction
>()(
  persist(
    (set) => ({
      enabled: true,
      setEnabled: (enabled) => set({ enabled }),
      setVisibleFields: (visibleFields) => set({ visibleFields }),
      visibleFields: [...NETWORK_LOG_FIELDS]
    }),
    {
      name: 'satsigner-network-log-settings',
      storage: createJSONStorage(() => mmkvStorage)
    }
  )
)
