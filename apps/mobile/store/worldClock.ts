import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { mmkvStorage } from '@/storage/mmkv'
import {
  addLocation,
  getEffectiveSelection,
  removeLocation,
  setHome
} from '@/utils/worldClock'
import type { WorldClockSelection } from '@/utils/worldClock'

type WorldClockAction = {
  addLocation: (id: string, deviceTimeZone: string) => void
  removeLocation: (id: string, deviceTimeZone: string) => void
  setHome: (id: string, deviceTimeZone: string) => void
}

const useWorldClockStore = create<WorldClockSelection & WorldClockAction>()(
  persist(
    (set) => ({
      addLocation: (id, deviceTimeZone) =>
        set((state) =>
          addLocation(getEffectiveSelection(state, deviceTimeZone), id)
        ),
      homeId: '',
      locationIds: [],
      removeLocation: (id, deviceTimeZone) =>
        set((state) =>
          removeLocation(getEffectiveSelection(state, deviceTimeZone), id)
        ),
      setHome: (id, deviceTimeZone) =>
        set((state) =>
          setHome(getEffectiveSelection(state, deviceTimeZone), id)
        )
    }),
    {
      name: 'world-clock-store',
      storage: createJSONStorage(() => mmkvStorage)
    }
  )
)

export { useWorldClockStore }
