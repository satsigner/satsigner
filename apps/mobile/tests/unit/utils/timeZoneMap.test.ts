import { TIME_ZONE_MAP_SIZE } from '@/constants/timeZoneMap'
import {
  getNightPath,
  getSubsolarPoint,
  isNight,
  projectToMap
} from '@/utils/timeZoneMap'

// Positions of labelled city dots in the source map, scaled to map units.
const SOURCE_FRAME_LEFT = 3.5
const SOURCE_FRAME_TOP = 22
const SCALE = 0.5

function fromSource(x: number, y: number) {
  return {
    x: (x - SOURCE_FRAME_LEFT) * SCALE,
    y: (y - SOURCE_FRAME_TOP) * SCALE
  }
}

describe('timeZoneMap', () => {
  it.each([
    ['London', 51.51, -0.13, 834.5, 324.8],
    ['Cairo', 30.04, 31.24, 989.8, 451.8],
    ['Tokyo', 35.68, 139.69, 1526.8, 420.7],
    ['Buenos Aires', -34.6, -58.38, 545.7, 783.6]
  ])('places %s on the source map dot', (_, lat, lon, sourceX, sourceY) => {
    const point = projectToMap(lat, lon)
    const expected = fromSource(sourceX, sourceY)
    expect(point.x).toBeCloseTo(expected.x, 0)
    expect(Math.abs(point.y - expected.y)).toBeLessThan(2)
  })

  it('wraps the far western Pacific onto the right edge', () => {
    const samoa = projectToMap(-13.8, -171.8)
    expect(samoa.x).toBeGreaterThan(TIME_ZONE_MAP_SIZE.width * 0.9)
  })

  it('puts the sun over the tropic of Cancer at the June solstice noon', () => {
    const sun = getSubsolarPoint(new Date(Date.UTC(2026, 5, 21, 12, 0)))
    expect(sun.lat).toBeCloseTo(23.4, 0)
    expect(sun.lon).toBeCloseTo(0, 5)
  })

  it('knows day from night', () => {
    const noonInLondon = new Date(Date.UTC(2026, 5, 21, 12, 0))
    expect(isNight(51.5, 0, noonInLondon)).toBe(false)
    expect(isNight(35.7, 139.7, new Date(Date.UTC(2026, 5, 21, 15, 0)))).toBe(
      true
    )
  })

  it('closes the night side over the dark pole', () => {
    const june = getNightPath(new Date(Date.UTC(2026, 5, 21, 12, 0)))
    const december = getNightPath(new Date(Date.UTC(2026, 11, 21, 12, 0)))
    expect(june.startsWith(`M0 ${TIME_ZONE_MAP_SIZE.height}`)).toBe(true)
    expect(december.startsWith('M0 0')).toBe(true)
    expect(june.endsWith('Z')).toBe(true)
  })

  it('keeps a near-zero southern declination closing over the north pole', () => {
    const date = new Date('2026-09-21T20:00:00Z')
    const sun = getSubsolarPoint(date)
    expect(sun.lat).toBeLessThan(0)
    expect(Math.abs(sun.lat)).toBeLessThan(0.1)
    expect(getNightPath(date).startsWith('M0 0')).toBe(true)
  })
})
