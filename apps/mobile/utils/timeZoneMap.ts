import { MS_PER_SECOND } from '@/constants/time'
import {
  TIME_ZONE_MAP_PROJECTION,
  TIME_ZONE_MAP_SIZE
} from '@/constants/timeZoneMap'

const DEGREES_PER_RADIAN = 180 / Math.PI
const MILLER_LATITUDE_FACTOR = 0.8
const MILLER_SCALE = 1.25
const FULL_TURN_DEGREES = 360
const DEGREES_PER_HOUR = 15
const SOLAR_NOON_HOUR = 12
const SECONDS_PER_HOUR = 3600
const AXIAL_TILT_DEGREES = 23.44
const DAYS_PER_YEAR = 365
const SOLSTICE_OFFSET_DAYS = 10
const MS_PER_DAY = 86_400_000
const TERMINATOR_STEP_DEGREES = 2
// Both map edges are included, so the terminator spans the full turn.
const TERMINATOR_POINT_COUNT = FULL_TURN_DEGREES / TERMINATOR_STEP_DEGREES + 1
// Keeps the terminator finite at the equinoxes, when it would run pole to pole.
const MIN_DECLINATION_DEGREES = 0.1

function toRadians(degrees: number) {
  return degrees / DEGREES_PER_RADIAN
}

// The westernmost longitude the map shows; anything west of it wraps to the
// right-hand edge, as in the source map.
const WEST_EDGE_LONGITUDE =
  -TIME_ZONE_MAP_PROJECTION.lon0X / TIME_ZONE_MAP_PROJECTION.pxPerDegree

export function projectToMap(lat: number, lon: number) {
  const { equatorY, lon0X, pxPerDegree } = TIME_ZONE_MAP_PROJECTION
  const wrappedLon = lon < WEST_EDGE_LONGITUDE ? lon + FULL_TURN_DEGREES : lon
  const radius = pxPerDegree * DEGREES_PER_RADIAN
  const millerY =
    MILLER_SCALE *
    Math.log(
      Math.tan(Math.PI / 4 + (MILLER_LATITUDE_FACTOR * toRadians(lat)) / 2)
    )
  return {
    x: lon0X + wrappedLon * pxPerDegree,
    y: equatorY - radius * millerY
  }
}

export function getSubsolarPoint(date: Date) {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1)
  const dayOfYear = (date.getTime() - startOfYear) / MS_PER_DAY
  const declination =
    -AXIAL_TILT_DEGREES *
    Math.cos(
      ((2 * Math.PI) / DAYS_PER_YEAR) * (dayOfYear + SOLSTICE_OFFSET_DAYS)
    )
  const utcHours = (date.getTime() / MS_PER_SECOND / SECONDS_PER_HOUR) % 24
  return {
    lat: declination,
    lon: -DEGREES_PER_HOUR * (utcHours - SOLAR_NOON_HOUR)
  }
}

export function isNight(lat: number, lon: number, date: Date) {
  const sun = getSubsolarPoint(date)
  const altitude =
    Math.sin(toRadians(lat)) * Math.sin(toRadians(sun.lat)) +
    Math.cos(toRadians(lat)) *
      Math.cos(toRadians(sun.lat)) *
      Math.cos(toRadians(lon - sun.lon))
  return altitude < 0
}

// Night side of the planet at the given instant, as a path in map units.
export function getNightPath(date: Date) {
  const sun = getSubsolarPoint(date)
  // Keep the sign: it decides which pole is dark.
  const declination =
    Math.abs(sun.lat) < MIN_DECLINATION_DEGREES
      ? Math.sign(sun.lat || 1) * MIN_DECLINATION_DEGREES
      : sun.lat
  const { width, height } = TIME_ZONE_MAP_SIZE

  const points = Array.from({ length: TERMINATOR_POINT_COUNT }, (_, index) => {
    const lon = WEST_EDGE_LONGITUDE + index * TERMINATOR_STEP_DEGREES
    const lat =
      DEGREES_PER_RADIAN *
      Math.atan(
        -Math.cos(toRadians(lon - sun.lon)) / Math.tan(toRadians(declination))
      )
    const x =
      TIME_ZONE_MAP_PROJECTION.lon0X +
      lon * TIME_ZONE_MAP_PROJECTION.pxPerDegree
    const { y } = projectToMap(lat, 0)
    return `${x.toFixed(1)} ${Math.min(height, Math.max(0, y)).toFixed(1)}`
  })

  // With the sun north of the equator the south pole is dark, so the night
  // side closes along the bottom edge, and the top edge otherwise.
  const closingY = declination > 0 ? height : 0
  return `M0 ${closingY}L${points.join('L')}L${width} ${closingY}Z`
}
