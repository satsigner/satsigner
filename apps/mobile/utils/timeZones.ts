import {
  HOURS_PER_DAY,
  MINUTES_PER_HOUR,
  MS_PER_MINUTE
} from '@/constants/time'
import { TIME_ZONE_CITIES } from '@/constants/timeZoneCities'
import type { TimeZoneCity } from '@/constants/timeZoneCities'
import { i18n, t } from '@/locales'

export type WorldClockLocation = {
  id: string
  name: string
  country: string
  timeZone: string
  lat: number | null
  lon: number | null
}

export type HourPeriod = 'night' | 'twilight' | 'day'

export type HourCell = {
  key: string
  hour: number
  minute: number
  period: HourPeriod
  // Set on the cell where a new local day begins.
  dayStart: { month: string; day: number } | null
}

const ZONE_ID_PREFIX = 'zone:'
const MS_PER_HOUR = MINUTES_PER_HOUR * MS_PER_MINUTE
const HOURS_BEFORE_TARGET = 3
const HOURS_AFTER_TARGET = 3
const NIGHT_END_HOUR = 6
const DAY_START_HOUR = 8
const DAY_END_HOUR = 18
const NIGHT_START_HOUR = 22
const JANUARY = 0
const JULY = 6
const SEARCH_LIMIT = 6
// Parts are parsed with Number(), so they are read in a fixed numeric locale;
// anything shown to the user follows the app's locale instead.
const PARTS_LOCALE = 'en-US'
const NOON = 12
const MINUTE_DIGITS = 2
const GMT = 'GMT'

type ZonedParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>()

function getPartsFormatter(timeZone: string) {
  const cached = partsFormatters.get(timeZone)
  if (cached) {
    return cached
  }
  const formatter = new Intl.DateTimeFormat(PARTS_LOCALE, {
    day: 'numeric',
    hour: 'numeric',
    hour12: false,
    minute: 'numeric',
    month: 'numeric',
    timeZone,
    year: 'numeric'
  })
  partsFormatters.set(timeZone, formatter)
  return formatter
}

export function getZonedParts(timeZone: string, date: Date): ZonedParts {
  const values: Record<string, number> = {}
  for (const part of getPartsFormatter(timeZone).formatToParts(date)) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value)
    }
  }
  return {
    day: values.day,
    // Some engines print midnight as 24 in 24-hour mode.
    hour: values.hour % HOURS_PER_DAY,
    minute: values.minute,
    month: values.month,
    year: values.year
  }
}

export function getOffsetMinutes(timeZone: string, date: Date): number {
  const { year, month, day, hour, minute } = getZonedParts(timeZone, date)
  const wallClockAsUtc = Date.UTC(year, month - 1, day, hour, minute)
  const instant = Math.floor(date.getTime() / MS_PER_MINUTE) * MS_PER_MINUTE
  return Math.round((wallClockAsUtc - instant) / MS_PER_MINUTE)
}

// Daylight saving only ever moves clocks forward, so the smaller of the
// January and July offsets is the zone's standard time in either hemisphere.
export function getStandardOffsetMinutes(timeZone: string, date: Date) {
  const year = date.getUTCFullYear()
  return Math.min(
    getOffsetMinutes(timeZone, new Date(Date.UTC(year, JANUARY, 1))),
    getOffsetMinutes(timeZone, new Date(Date.UTC(year, JULY, 1)))
  )
}

function formatGmtOffset(offsetMinutes: number): string {
  if (offsetMinutes === 0) {
    return GMT
  }
  const sign = offsetMinutes < 0 ? '-' : '+'
  const total = Math.abs(offsetMinutes)
  const hours = Math.floor(total / MINUTES_PER_HOUR)
  const minutes = total % MINUTES_PER_HOUR
  const minutesText =
    minutes === 0 ? '' : `:${String(minutes).padStart(MINUTE_DIGITS, '0')}`
  return `${GMT}${sign}${hours}${minutesText}`
}

export function getZoneAbbreviation(timeZone: string, date: Date): string {
  const parts = new Intl.DateTimeFormat(i18n.locale, {
    timeZone,
    timeZoneName: 'short'
  }).formatToParts(date)
  const name = parts.find((part) => part.type === 'timeZoneName')?.value ?? ''
  // Hermes on iOS cuts "GMT+9" down to "GMT", so the offset is written here.
  return name.startsWith(GMT)
    ? formatGmtOffset(getOffsetMinutes(timeZone, date))
    : name
}

export function getMeridiem(hour: number) {
  return hour < NOON
    ? t('converter.time.world.am')
    : t('converter.time.world.pm')
}

export function formatHourCell(cell: HourCell) {
  return {
    hour: String(cell.hour % NOON || NOON),
    meridiem: getMeridiem(cell.hour),
    minutes:
      cell.minute === 0
        ? null
        : String(cell.minute).padStart(MINUTE_DIGITS, '0')
  }
}

// Spoken like the visible cell: "9 pm", or "9:30 pm" off the hour.
export function formatHourCellLabel(cell: HourCell) {
  const { hour, meridiem, minutes } = formatHourCell(cell)
  return minutes ? `${hour}:${minutes} ${meridiem}` : `${hour} ${meridiem}`
}

export function formatClockTime(timeZone: string, date: Date) {
  const { hour, minute } = getZonedParts(timeZone, date)
  return {
    meridiem: getMeridiem(hour),
    time: `${hour % NOON || NOON}:${String(minute).padStart(MINUTE_DIGITS, '0')}`
  }
}

export function formatClockDate(timeZone: string, date: Date) {
  return new Intl.DateTimeFormat(i18n.locale, {
    day: 'numeric',
    month: 'short',
    timeZone,
    weekday: 'short'
  }).format(date)
}

function formatMonthShort(timeZone: string, date: Date) {
  return new Intl.DateTimeFormat(i18n.locale, { month: 'short', timeZone })
    .format(date)
    .toUpperCase()
}

export function formatOffsetDifference(minutes: number): string {
  if (minutes === 0) {
    return ''
  }
  const sign = minutes > 0 ? '+' : '−'
  const hours = Math.abs(minutes) / MINUTES_PER_HOUR
  return `${sign}${Number.isInteger(hours) ? hours : hours.toFixed(2).replace(/0$/, '')}`
}

function getHourPeriod(hour: number): HourPeriod {
  if (hour < NIGHT_END_HOUR || hour >= NIGHT_START_HOUR) {
    return 'night'
  }
  if (hour < DAY_START_HOUR || hour >= DAY_END_HOUR) {
    return 'twilight'
  }
  return 'day'
}

// A window of hours around the target, cut on the home location's hour
// boundaries, so every row lines up on the same instants and the target sits
// in the middle column.
export function buildHourColumns(homeTimeZone: string, target: Date) {
  const { minute } = getZonedParts(homeTimeZone, target)
  const targetMinute = Math.floor(target.getTime() / MS_PER_MINUTE)
  const targetHourStart = (targetMinute - minute) * MS_PER_MINUTE
  const columns = Array.from(
    { length: HOURS_BEFORE_TARGET + 1 + HOURS_AFTER_TARGET },
    (_, index) =>
      new Date(targetHourStart + (index - HOURS_BEFORE_TARGET) * MS_PER_HOUR)
  )
  return { columns, targetColumn: HOURS_BEFORE_TARGET }
}

// Where daylight saving skips midnight, the new day starts on a later hour,
// so a change of date marks it too.
export function buildHourCells(timeZone: string, columns: Date[]): HourCell[] {
  const zonedColumns = columns.map((column) => getZonedParts(timeZone, column))
  return columns.map((column, index) => {
    const { day, hour, minute } = zonedColumns[index]
    const startsDay =
      hour === 0 || (index > 0 && zonedColumns[index - 1].day !== day)
    return {
      dayStart: startsDay
        ? { day, month: formatMonthShort(timeZone, column) }
        : null,
      hour,
      key: `${index}-${column.getTime()}`,
      minute,
      period: getHourPeriod(hour)
    }
  })
}

function isValidTimeZone(timeZone: string) {
  try {
    return Boolean(
      new Intl.DateTimeFormat(PARTS_LOCALE, { timeZone }).resolvedOptions()
        .timeZone
    )
  } catch {
    return false
  }
}

function fromCity(city: TimeZoneCity): WorldClockLocation {
  return { ...city }
}

function zoneDisplayName(timeZone: string) {
  return timeZone.split('/').at(-1)?.replaceAll('_', ' ') ?? timeZone
}

export function zoneLocationId(timeZone: string) {
  return `${ZONE_ID_PREFIX}${timeZone}`
}

// A location is a known city or, for any other IANA zone, the zone itself.
export function resolveLocation(id: string): WorldClockLocation | null {
  const city = TIME_ZONE_CITIES.find((candidate) => candidate.id === id)
  if (city) {
    return fromCity(city)
  }
  if (!id.startsWith(ZONE_ID_PREFIX)) {
    return null
  }
  const timeZone = id.slice(ZONE_ID_PREFIX.length)
  if (!isValidTimeZone(timeZone)) {
    return null
  }
  return {
    country: timeZone.split('/')[0].replaceAll('_', ' '),
    id,
    lat: null,
    lon: null,
    name: zoneDisplayName(timeZone),
    timeZone
  }
}

export function getDeviceLocationId(deviceTimeZone: string) {
  const city = TIME_ZONE_CITIES.find(
    (candidate) => candidate.timeZone === deviceTimeZone
  )
  return city ? city.id : zoneLocationId(deviceTimeZone)
}

function normalize(text: string) {
  return text
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036F]/g, '')
    .replaceAll('_', ' ')
    .toLowerCase()
}

const MATCH_RANK = {
  country: 2,
  nameContains: 1,
  namePrefix: 0,
  timeZone: 3
}

// Place names outrank countries, which outrank zone names, so "sao" lists
// São Paulo before other cities that share its zone.
function getMatchRank(city: TimeZoneCity, needle: string): number | null {
  const name = normalize(city.name)
  if (name.startsWith(needle)) {
    return MATCH_RANK.namePrefix
  }
  if (name.includes(needle)) {
    return MATCH_RANK.nameContains
  }
  if (normalize(city.country).includes(needle)) {
    return MATCH_RANK.country
  }
  if (normalize(city.timeZone).includes(needle)) {
    return MATCH_RANK.timeZone
  }
  return null
}

export function searchLocations(
  query: string,
  excludeIds: string[],
  availableTimeZones: string[] = []
): WorldClockLocation[] {
  const needle = normalize(query.trim())
  if (!needle) {
    return []
  }
  const excluded = new Set(excludeIds)

  const cities = TIME_ZONE_CITIES.filter((city) => !excluded.has(city.id))
    .map((city) => ({ city, rank: getMatchRank(city, needle) }))
    .filter(({ rank }) => rank !== null)
    .toSorted(
      (a, b) =>
        (a.rank ?? 0) - (b.rank ?? 0) || a.city.name.localeCompare(b.city.name)
    )
    .map(({ city }) => fromCity(city))
    .slice(0, SEARCH_LIMIT)

  // A raw zone is offered only when no listed or saved city shows it already.
  // Resolving one builds an Intl formatter, so only the zones that fit in the
  // results are resolved.
  const savedCityZones = TIME_ZONE_CITIES.filter((city) =>
    excluded.has(city.id)
  ).map((city) => city.timeZone)
  const coveredZones = new Set([
    ...savedCityZones,
    ...cities.map((city) => city.timeZone)
  ])
  const zones = availableTimeZones
    .filter(
      (timeZone) =>
        !coveredZones.has(timeZone) &&
        !excluded.has(zoneLocationId(timeZone)) &&
        normalize(timeZone).includes(needle)
    )
    .slice(0, SEARCH_LIMIT - cities.length)
    .map((timeZone) => resolveLocation(zoneLocationId(timeZone)))
    .filter((location) => location !== null)

  return [...cities, ...zones]
}
