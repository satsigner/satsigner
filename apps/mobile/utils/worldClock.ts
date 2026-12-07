import {
  buildHourCells,
  buildHourColumns,
  formatClockDate,
  formatClockTime,
  formatOffsetDifference,
  getDeviceLocationId,
  getOffsetMinutes,
  getStandardOffsetMinutes,
  getZoneAbbreviation,
  resolveLocation
} from '@/utils/timeZones'
import type { HourCell, WorldClockLocation } from '@/utils/timeZones'

export type WorldClockSelection = {
  locationIds: string[]
  homeId: string
}

const DEFAULT_COMPANION_IDS = ['london', 'new-york', 'tokyo']

// Until the user edits the list, the world clock starts from the device's
// zone as home plus a few reference cities.
export function getDefaultSelection(
  deviceTimeZone: string
): WorldClockSelection {
  const homeId = getDeviceLocationId(deviceTimeZone)
  return {
    homeId,
    locationIds: [
      homeId,
      ...DEFAULT_COMPANION_IDS.filter((id) => id !== homeId)
    ]
  }
}

// An empty list means the user never edited it, so the defaults follow the
// device's zone until the first change.
export function getEffectiveSelection(
  selection: WorldClockSelection,
  deviceTimeZone: string
): WorldClockSelection {
  return selection.locationIds.length > 0
    ? selection
    : getDefaultSelection(deviceTimeZone)
}

export function resolveSelection(
  selection: WorldClockSelection,
  deviceTimeZone: string
) {
  const effective = getEffectiveSelection(selection, deviceTimeZone)
  const locations = effective.locationIds
    .map(resolveLocation)
    .filter((location) => location !== null)
  const home =
    locations.find((location) => location.id === effective.homeId) ??
    locations[0]
  return { home, locations }
}

export function addLocation(
  selection: WorldClockSelection,
  id: string
): WorldClockSelection {
  if (selection.locationIds.includes(id)) {
    return selection
  }
  return { ...selection, locationIds: [...selection.locationIds, id] }
}

// The last location stays, so there is always a home to line rows up on.
export function removeLocation(
  selection: WorldClockSelection,
  id: string
): WorldClockSelection {
  const locationIds = selection.locationIds.filter(
    (locationId) => locationId !== id
  )
  if (locationIds.length === 0) {
    return selection
  }
  return {
    homeId: selection.homeId === id ? locationIds[0] : selection.homeId,
    locationIds
  }
}

export function setHome(
  selection: WorldClockSelection,
  id: string
): WorldClockSelection {
  if (!selection.locationIds.includes(id)) {
    return selection
  }
  return {
    homeId: id,
    locationIds: [id, ...selection.locationIds.filter((other) => other !== id)]
  }
}

export type WorldClockRow = {
  location: WorldClockLocation
  isHome: boolean
  abbreviation: string
  offsetLabel: string
  standardOffsetMinutes: number
  time: string
  meridiem: string
  date: string
  isOtherDay: boolean
  cells: HourCell[]
}

// Every row is laid out on the home location's day, so a column is one
// instant across all rows.
export function buildWorldClock(
  locations: WorldClockLocation[],
  home: WorldClockLocation,
  target: Date
) {
  const { columns, targetColumn } = buildHourColumns(home.timeZone, target)
  const homeOffset = getOffsetMinutes(home.timeZone, target)
  const homeDate = formatClockDate(home.timeZone, target)

  const rows: WorldClockRow[] = locations.map((location) => {
    const clock = formatClockTime(location.timeZone, target)
    const date = formatClockDate(location.timeZone, target)
    return {
      abbreviation: getZoneAbbreviation(location.timeZone, target),
      cells: buildHourCells(location.timeZone, columns),
      date,
      isHome: location.id === home.id,
      isOtherDay: date !== homeDate,
      location,
      meridiem: clock.meridiem,
      offsetLabel: formatOffsetDifference(
        getOffsetMinutes(location.timeZone, target) - homeOffset
      ),
      standardOffsetMinutes: getStandardOffsetMinutes(
        location.timeZone,
        target
      ),
      time: clock.time
    }
  })

  return { columns, rows, targetColumn }
}

export type { WorldClockLocation }
