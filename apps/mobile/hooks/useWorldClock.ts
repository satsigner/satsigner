import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import type { TimeZoneMapMarker } from '@/components/SSTimeZoneMap'
import { useWorldClockStore } from '@/store/worldClock'
import { searchLocations } from '@/utils/timeZones'
import type { WorldClockLocation } from '@/utils/timeZones'
import { buildWorldClock, resolveSelection } from '@/utils/worldClock'

const FALLBACK_TIME_ZONE = 'UTC'

function getDeviceTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || FALLBACK_TIME_ZONE
}

// Not every JS engine lists its zones; without the list, search still finds
// the built-in cities.
function getAvailableTimeZones(): string[] {
  try {
    return typeof Intl.supportedValuesOf === 'function'
      ? Intl.supportedValuesOf('timeZone')
      : []
  } catch {
    return []
  }
}

export function useWorldClock(target: Date) {
  const deviceTimeZone = getDeviceTimeZone()
  const [query, setQuery] = useState('')
  const [homeId, locationIds, add, remove, makeHome] = useWorldClockStore(
    useShallow((state) => [
      state.homeId,
      state.locationIds,
      state.addLocation,
      state.removeLocation,
      state.setHome
    ])
  )

  const { home, locations } = resolveSelection(
    { homeId, locationIds },
    deviceTimeZone
  )
  const clock = home
    ? buildWorldClock(locations, home, target)
    : { columns: [], rows: [], targetColumn: 0 }

  const homeRow = clock.rows.find((row) => row.isHome)
  const markers: TimeZoneMapMarker[] = clock.rows
    .filter((row) => row.location.lat !== null && row.location.lon !== null)
    .map((row) => ({
      id: row.location.id,
      isHome: row.isHome,
      label: row.location.name,
      lat: row.location.lat ?? 0,
      lon: row.location.lon ?? 0
    }))

  const results = searchLocations(
    query,
    locations.map((location) => location.id),
    query.trim() ? getAvailableTimeZones() : []
  )

  function selectResult(location: WorldClockLocation) {
    add(location.id, deviceTimeZone)
    setQuery('')
  }

  return {
    canRemove: locations.length > 1,
    columns: clock.columns,
    map: {
      highlightedOffsetsMinutes: clock.rows.map(
        (row) => row.standardOffsetMinutes
      ),
      homeOffsetMinutes: homeRow?.standardOffsetMinutes ?? null,
      markers
    },
    query,
    remove: (id: string) => remove(id, deviceTimeZone),
    results,
    rows: clock.rows,
    selectResult,
    setHome: (id: string) => makeHome(id, deviceTimeZone),
    setQuery,
    targetColumn: clock.targetColumn
  }
}
