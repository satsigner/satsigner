import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { mmkvStorage } from '@/storage/mmkv'
import {
  addLocation,
  getDefaultSelection,
  removeLocation,
  setHome
} from '@/utils/worldClock'
import type { WorldClockSelection } from '@/utils/worldClock'

type WorldClockAction = {
  addLocation: (id: string, deviceTimeZone: string) => void
  removeLocation: (id: string, deviceTimeZone: string) => void
  setHome: (id: string, deviceTimeZone: string) => void
}

// An empty list means the user never edited it, so the defaults follow the
// device's zone until the first change.
function current(state: WorldClockSelection, deviceTimeZone: string) {
  return state.locationIds.length > 0
    ? state
    : getDefaultSelection(deviceTimeZone)
}

const useWorldClockStore = create<WorldClockSelection & WorldClockAction>()(
  persist(
    (set) => ({
      addLocation: (id, deviceTimeZone) =>
        set((state) => addLocation(current(state, deviceTimeZone), id)),
      homeId: '',
      locationIds: [],
      removeLocation: (id, deviceTimeZone) =>
        set((state) => removeLocation(current(state, deviceTimeZone), id)),
      setHome: (id, deviceTimeZone) =>
        set((state) => setHome(current(state, deviceTimeZone), id))
    }),
    {
      name: 'world-clock-store',
      storage: createJSONStorage(() => mmkvStorage)
    }
  )
)

export { useWorldClockStore }
