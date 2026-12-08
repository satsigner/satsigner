#!/usr/bin/env node
// Builds constants/timeZoneMap.ts from Wikimedia Commons'
// "Time zones of the world – UTC+13" by Theklan, CC BY-SA 4.0:
// https://commons.wikimedia.org/wiki/File:Time_zones_of_the_world_-_UTC%2B13.svg
//
// Usage: node scripts/build-timezone-map.mjs path/to/source.svg
//
// The source is a Miller cylindrical map. Ocean bands carry their UTC offset
// in their class (w9, w530, w-930); land regions carry a country or zone code
// (cn, ru9, us-5), so each region takes the offset of the ocean band under its
// centre, with overrides where no band shares its offset. Shapes are
// simplified, scaled and merged per offset to keep the bundle small.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUTPUT = join(
  dirname(fileURLToPath(import.meta.url)),
  '../constants/timeZoneMap.ts'
)

const FRAME = { bottom: 944, left: 3.5, right: 1785.5, top: 22 }
const SCALE = 0.5
const SIMPLIFY_TOLERANCE = 0.8
const MIN_RING_AREA = 1

// Projection of the source, measured from its graticule: 15° meridians every
// 74.25 px, the equator at y 604.9 and parallels matching Miller's formula.
const SOURCE_LON0_X = 835.1
const SOURCE_PX_PER_DEGREE = 74.25 / 15
const SOURCE_EQUATOR_Y = 604.9

// Regions whose offset has no ocean band of its own.
const OFFSET_OVERRIDES = { bt: 360, np: 345 }

const NON_REGION_CLASSES = new Set([
  'b',
  'c',
  'd',
  'l',
  'm',
  'n',
  'p',
  's',
  't',
  'z'
])

const svgPath = process.argv[2]
if (!svgPath) {
  console.error('Usage: node scripts/build-timezone-map.mjs source.svg')
  process.exit(1)
}
const svg = readFileSync(svgPath, 'utf8')

const TOKEN = /[mlhvzMLHVZ]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g

function parsePath(d) {
  const tokens = d.match(TOKEN) ?? []
  const rings = []
  let ring = []
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  let command = null
  let index = 0

  const next = () => Number.parseFloat(tokens[index++])

  while (index < tokens.length) {
    const token = tokens[index]
    if (/^[mlhvzMLHVZ]$/.test(token)) {
      command = token
      index += 1
      if (command === 'z' || command === 'Z') {
        if (ring.length) {
          rings.push(ring)
        }
        ring = []
        x = startX
        y = startY
        continue
      }
      if (command === 'm' || command === 'M') {
        let nx = next()
        let ny = next()
        if (command === 'm') {
          nx += x
          ny += y
        }
        if (ring.length) {
          rings.push(ring)
        }
        x = nx
        y = ny
        startX = x
        startY = y
        ring = [[x, y]]
        command = command === 'm' ? 'l' : 'L'
      }
      continue
    }
    if (command === 'l' || command === 'L') {
      let nx = next()
      let ny = next()
      if (command === 'l') {
        nx += x
        ny += y
      }
      x = nx
      y = ny
    } else if (command === 'h' || command === 'H') {
      const nx = next()
      x = command === 'h' ? x + nx : nx
    } else if (command === 'v' || command === 'V') {
      const ny = next()
      y = command === 'v' ? y + ny : ny
    } else {
      throw new Error(`Unsupported path command ${command}`)
    }
    ring.push([x, y])
  }
  if (ring.length) {
    rings.push(ring)
  }
  return rings
}

function signedArea(ring) {
  let sum = 0
  for (let i = 0; i < ring.length; i += 1) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[(i + 1) % ring.length]
    sum += x1 * y2 - x2 * y1
  }
  return sum / 2
}

function contains(point, ring) {
  const [x, y] = point
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

function distanceToSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax
  const dy = by - ay
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared === 0) {
    return Math.hypot(px - ax, py - ay)
  }
  const t = Math.max(
    0,
    Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared)
  )
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

function simplify(points, tolerance) {
  if (points.length < 3) {
    return points
  }
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()
    let maxDistance = 0
    let maxIndex = -1
    for (let i = first + 1; i < last; i += 1) {
      const distance = distanceToSegment(points[i], points[first], points[last])
      if (distance > maxDistance) {
        maxDistance = distance
        maxIndex = i
      }
    }
    if (maxDistance > tolerance) {
      keep[maxIndex] = 1
      stack.push([first, maxIndex], [maxIndex, last])
    }
  }
  return points.filter((_, i) => keep[i])
}

function toOutput([x, y]) {
  return [
    Math.round((x - FRAME.left) * SCALE),
    Math.round((y - FRAME.top) * SCALE)
  ]
}

function encodeRings(rings) {
  const parts = []
  for (const ring of rings) {
    const closed = [...ring, ring[0]]
    const simplified = simplify(closed, SIMPLIFY_TOLERANCE).map(toOutput)
    const deduped = simplified.filter(
      (point, i) =>
        i === 0 ||
        point[0] !== simplified[i - 1][0] ||
        point[1] !== simplified[i - 1][1]
    )
    if (deduped.length < 4 || Math.abs(signedArea(deduped)) < MIN_RING_AREA) {
      continue
    }
    let [px, py] = deduped[0]
    let out = `M${px} ${py}l`
    const steps = []
    for (const [x, y] of deduped.slice(1, -1)) {
      steps.push(`${x - px} ${y - py}`)
      px = x
      py = y
    }
    out += `${steps.join(' ')}z`
    parts.push(out.replaceAll(' -', '-'))
  }
  return parts.join('')
}

function offsetFromBandClass(name) {
  const match = /^w(-?)(\d+)$/.exec(name)
  if (!match) {
    return null
  }
  const [, sign, digits] = match
  const hours =
    digits.length >= 3 ? Number(digits.slice(0, -2)) : Number(digits)
  const minutes = digits.length >= 3 ? Number(digits.slice(-2)) : 0
  const total = hours * 60 + minutes
  return sign ? -total : total
}

const elements = []
for (const match of svg.matchAll(/<path([^>]*?)\/?>/g)) {
  const attributes = match[1]
  const className = /class="([^"]*)"/.exec(attributes)?.[1]
  const d = /\sd="([^"]*)"/.exec(attributes)?.[1]
  if (className && d) {
    elements.push({ classes: className.split(/\s+/), d })
  }
}

const bands = []
const regions = []
let dateLine = ''

for (const { classes, d } of elements) {
  const [name] = classes
  const bandOffset = offsetFromBandClass(name)
  if (bandOffset !== null && classes.length === 1) {
    bands.push({ name, offsetMinutes: bandOffset, rings: parsePath(d) })
    continue
  }
  if (name === 'l') {
    dateLine = d
    continue
  }
  // Lines between two areas are named after both (az-am) and styled as a
  // border class; zone codes like ca-5 also contain a dash but are filled.
  const isBorderLine =
    classes.some((cls) => ['b', 'd', 's', 't'].includes(cls)) &&
    /^[a-z]+(?:-?\d+[a-z]?)?-[a-z]/.test(name)
  const isRegion =
    !NON_REGION_CLASSES.has(name) &&
    !isBorderLine &&
    !classes.includes('n') &&
    !classes.includes('z') &&
    !name.includes('-w') &&
    !/^w-?\d/.test(name)
  if (isRegion) {
    regions.push({ name, rings: parsePath(d) })
  }
}

function bandOffsetAt(point) {
  for (const band of bands) {
    const hits = band.rings.filter((ring) => contains(point, ring)).length
    if (hits % 2 === 1) {
      return band.offsetMinutes
    }
  }
  return null
}

function centreOf(rings) {
  const largest = rings.reduce((best, ring) =>
    Math.abs(signedArea(ring)) > Math.abs(signedArea(best)) ? ring : best
  )
  const x = largest.reduce((sum, [px]) => sum + px, 0) / largest.length
  const y = largest.reduce((sum, [, py]) => sum + py, 0) / largest.length
  return [x, y]
}

const landByOffset = new Map()
const unassigned = []
for (const region of regions) {
  const offset =
    OFFSET_OVERRIDES[region.name] ?? bandOffsetAt(centreOf(region.rings))
  if (offset === null || offset === undefined) {
    unassigned.push(region.name)
    continue
  }
  const rings = landByOffset.get(offset) ?? []
  rings.push(...region.rings)
  landByOffset.set(offset, rings)
}

if (unassigned.length) {
  console.error(`No offset for: ${unassigned.join(', ')}`)
  process.exit(1)
}

function encodeLine(d) {
  return parsePath(d)
    .map((ring) => {
      const points = ring.map(toOutput)
      const [first, ...rest] = points
      return `M${first[0]} ${first[1]}${rest.map(([x, y]) => `L${x} ${y}`).join('')}`
    })
    .join('')
}

const width = Math.round((FRAME.right - FRAME.left) * SCALE)
const height = Math.round((FRAME.bottom - FRAME.top) * SCALE)

const sortByOffset = (a, b) => b.offsetMinutes - a.offsetMinutes

const oceanEntries = bands
  .map((band) => ({
    d: encodeRings(band.rings),
    offsetMinutes: band.offsetMinutes
  }))
  .sort(sortByOffset)
const landEntries = [...landByOffset.entries()]
  .map(([offsetMinutes, rings]) => ({ d: encodeRings(rings), offsetMinutes }))
  .sort(sortByOffset)

const formatEntries = (entries) =>
  entries
    .map(
      ({ d, offsetMinutes }) =>
        `  { d: '${d}', offsetMinutes: ${offsetMinutes} }`
    )
    .join(',\n')

const output = `// Generated by scripts/build-timezone-map.mjs. Do not edit by hand.
//
// Adapted from "Time zones of the world – UTC+13" by Theklan,
// https://commons.wikimedia.org/wiki/File:Time_zones_of_the_world_-_UTC%2B13.svg
// licensed CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).
// Changes: labels, borders and stripes removed, shapes simplified, regions
// merged by UTC offset. This adapted map data is licensed CC BY-SA 4.0.

export type TimeZoneMapShape = {
  d: string
  offsetMinutes: number
}

export const TIME_ZONE_MAP_SIZE = { height: ${height}, width: ${width} }

// Miller cylindrical, in map units.
export const TIME_ZONE_MAP_PROJECTION = {
  equatorY: ${Number(((SOURCE_EQUATOR_Y - FRAME.top) * SCALE).toFixed(2))},
  lon0X: ${Number(((SOURCE_LON0_X - FRAME.left) * SCALE).toFixed(2))},
  pxPerDegree: ${Number((SOURCE_PX_PER_DEGREE * SCALE).toFixed(4))}
}

export const TIME_ZONE_OCEAN_BANDS: TimeZoneMapShape[] = [
${formatEntries(oceanEntries)}
]

export const TIME_ZONE_LAND: TimeZoneMapShape[] = [
${formatEntries(landEntries)}
]

export const TIME_ZONE_DATE_LINE = '${encodeLine(dateLine)}'
`

writeFileSync(OUTPUT, output)
console.log(
  `Wrote ${OUTPUT}: ${oceanEntries.length} bands, ${landEntries.length} land offsets, ${(output.length / 1024).toFixed(0)} KB`
)
