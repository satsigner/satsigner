import {
  DIFFICULTY_ADJUSTMENT_INTERVAL,
  TARGET_BLOCK_TIME_SECONDS
} from '@/constants/consensus'
import {
  DAYS_PER_WEEK,
  HOURS_PER_DAY,
  MINUTES_PER_HOUR,
  MS_PER_SECOND,
  SECONDS_PER_MINUTE
} from '@/constants/time'
import {
  blockSubsidySats,
  blocksUntilHalving,
  halvingEpoch
} from '@/utils/bitcoin/consensus'

export type ChainTip = {
  height: number
  timestampSec: number
}

export type TimeUnit =
  | 'minutes'
  | 'hours'
  | 'days'
  | 'weeks'
  | 'months'
  | 'years'

export type BlockDuration = Record<TimeUnit, number>

export type TimeDirection = 'future' | 'past'

// Mean Gregorian calendar lengths, so a year of blocks is 52,596 rather than
// a 365-day approximation that drifts a day every four years.
const DAYS_PER_MEAN_YEAR = 365.2425
const MONTHS_PER_YEAR = 12

const MINUTES_PER_BLOCK = TARGET_BLOCK_TIME_SECONDS / SECONDS_PER_MINUTE
const MINUTES_PER_DAY = MINUTES_PER_HOUR * HOURS_PER_DAY

const MINUTES_PER_UNIT: BlockDuration = {
  days: MINUTES_PER_DAY,
  hours: MINUTES_PER_HOUR,
  minutes: 1,
  months: (MINUTES_PER_DAY * DAYS_PER_MEAN_YEAR) / MONTHS_PER_YEAR,
  weeks: MINUTES_PER_DAY * DAYS_PER_WEEK,
  years: MINUTES_PER_DAY * DAYS_PER_MEAN_YEAR
}

export const TIME_UNITS: TimeUnit[] = [
  'minutes',
  'hours',
  'days',
  'weeks',
  'months',
  'years'
]

export function blocksToDuration(blocks: number): BlockDuration {
  const minutes = Math.abs(blocks) * MINUTES_PER_BLOCK
  return {
    days: minutes / MINUTES_PER_UNIT.days,
    hours: minutes / MINUTES_PER_UNIT.hours,
    minutes,
    months: minutes / MINUTES_PER_UNIT.months,
    weeks: minutes / MINUTES_PER_UNIT.weeks,
    years: minutes / MINUTES_PER_UNIT.years
  }
}

export function durationToBlocks(unit: TimeUnit, value: number): number {
  return Math.round(
    (Math.abs(value) * MINUTES_PER_UNIT[unit]) / MINUTES_PER_BLOCK
  )
}

export function applyDirection(
  tipHeight: number,
  blocks: number,
  direction: TimeDirection
): number {
  const target =
    direction === 'future' ? tipHeight + blocks : tipHeight - blocks
  return Math.max(0, target)
}

export function getDirection(
  tipHeight: number,
  targetHeight: number
): TimeDirection {
  return targetHeight < tipHeight ? 'past' : 'future'
}

// Targets ten-minute blocks from the tip. Real blocks drift from that, so
// the further a height is from the tip the rougher the date.
export function estimateDateForHeight(height: number, tip: ChainTip): Date {
  const deltaSec = (height - tip.height) * TARGET_BLOCK_TIME_SECONDS
  return new Date((tip.timestampSec + deltaSec) * MS_PER_SECOND)
}

export function estimateHeightForDate(date: Date, tip: ChainTip): number {
  const deltaSec = date.getTime() / MS_PER_SECOND - tip.timestampSec
  return Math.max(
    0,
    tip.height + Math.round(deltaSec / TARGET_BLOCK_TIME_SECONDS)
  )
}

export function describeHeight(height: number) {
  return {
    blocksToHalving: blocksUntilHalving(height),
    blocksToRetarget:
      DIFFICULTY_ADJUSTMENT_INTERVAL -
      (height % DIFFICULTY_ADJUSTMENT_INTERVAL),
    difficultyEpoch: Math.floor(height / DIFFICULTY_ADJUSTMENT_INTERVAL),
    halvingEpoch: halvingEpoch(height),
    subsidySats: blockSubsidySats(height)
  }
}

export function formatMonthYear(timestampSec: number) {
  return new Date(timestampSec * MS_PER_SECOND).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric'
  })
}

export type TimeField = 'height' | 'blocks' | TimeUnit

export type TimeAnchor = {
  field: TimeField
  value: number
}

const DISPLAY_DECIMALS_FACTOR = 100

function roundForDisplay(value: number) {
  return Math.round(value * DISPLAY_DECIMALS_FACTOR) / DISPLAY_DECIMALS_FACTOR
}

// About 19,000 years of blocks: far enough for any input, near enough that the
// estimated date stays inside the range a JS Date can hold.
export const MAX_TARGET_HEIGHT = 1_000_000_000

function requestedHeight(
  anchor: TimeAnchor,
  direction: TimeDirection,
  tipHeight: number
): number {
  if (anchor.field === 'height') {
    return Math.max(0, Math.round(anchor.value))
  }
  const blocks =
    anchor.field === 'blocks'
      ? Math.round(Math.abs(anchor.value))
      : durationToBlocks(anchor.field, anchor.value)
  return applyDirection(tipHeight, blocks, direction)
}

export function resolveTargetHeight(
  anchor: TimeAnchor,
  direction: TimeDirection,
  tipHeight: number
): number {
  return Math.min(
    MAX_TARGET_HEIGHT,
    requestedHeight(anchor, direction, tipHeight)
  )
}

// Every field shows the value derived from the target height, except the
// one being typed in, which keeps the user's exact input.
export function buildTimeConversion(
  anchor: TimeAnchor | null,
  direction: TimeDirection,
  tip: ChainTip
) {
  const targetHeight = anchor
    ? resolveTargetHeight(anchor, direction, tip.height)
    : tip.height
  const distance = Math.abs(targetHeight - tip.height)
  const duration = blocksToDuration(distance)

  const derived: Record<TimeField, number> = {
    blocks: distance,
    days: roundForDisplay(duration.days),
    height: targetHeight,
    hours: roundForDisplay(duration.hours),
    minutes: roundForDisplay(duration.minutes),
    months: roundForDisplay(duration.months),
    weeks: roundForDisplay(duration.weeks),
    years: roundForDisplay(duration.years)
  }
  const values = anchor ? { ...derived, [anchor.field]: anchor.value } : derived

  return {
    ...describeHeight(targetHeight),
    direction:
      anchor?.field === 'height'
        ? getDirection(tip.height, targetHeight)
        : direction,
    distance,
    estimatedDate: estimateDateForHeight(targetHeight, tip),
    isTip: distance === 0,
    targetHeight,
    values
  }
}
