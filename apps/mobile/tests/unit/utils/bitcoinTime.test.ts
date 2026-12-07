import {
  applyDirection,
  blocksToDuration,
  buildTimeConversion,
  describeHeight,
  durationToBlocks,
  estimateDateForHeight,
  estimateHeightForDate,
  getDirection,
  MAX_TARGET_HEIGHT,
  resolveTargetHeight,
  TIME_UNITS
} from '@/utils/bitcoinTime'

const TIP = { height: 900_000, timestampSec: 1_750_000_000 }

describe('bitcoinTime', () => {
  it('turns blocks into durations at ten minutes a block', () => {
    const day = blocksToDuration(144)
    expect(day.minutes).toBe(1440)
    expect(day.hours).toBe(24)
    expect(day.days).toBe(1)
    expect(day.weeks).toBeCloseTo(1 / 7)
  })

  it('treats a negative block distance as a positive duration', () => {
    expect(blocksToDuration(-6).hours).toBe(1)
  })

  it('turns durations into whole blocks', () => {
    expect(durationToBlocks('days', 1)).toBe(144)
    expect(durationToBlocks('weeks', 2)).toBe(2016)
    expect(durationToBlocks('years', 1)).toBe(52_595)
    expect(durationToBlocks('minutes', 4)).toBe(0)
  })

  it('round-trips a block count through every unit', () => {
    const duration = blocksToDuration(4321)
    for (const unit of TIME_UNITS) {
      expect(durationToBlocks(unit, duration[unit])).toBe(4321)
    }
  })

  it('places a target before or after the tip and never below genesis', () => {
    expect(applyDirection(100, 30, 'future')).toBe(130)
    expect(applyDirection(100, 30, 'past')).toBe(70)
    expect(applyDirection(100, 300, 'past')).toBe(0)
    expect(getDirection(100, 99)).toBe('past')
    expect(getDirection(100, 100)).toBe('future')
  })

  it('estimates dates and heights from the tip', () => {
    const inADay = estimateDateForHeight(TIP.height + 144, TIP)
    expect(inADay.getTime()).toBe((TIP.timestampSec + 86_400) * 1000)
    expect(estimateHeightForDate(inADay, TIP)).toBe(TIP.height + 144)
    expect(estimateHeightForDate(new Date(0), TIP)).toBe(0)
  })

  it('describes the halving and difficulty epoch of a height', () => {
    expect(describeHeight(840_000)).toStrictEqual({
      blocksToHalving: 210_000,
      blocksToRetarget: 672,
      difficultyEpoch: 416,
      halvingEpoch: 4,
      subsidySats: 312_500_000
    })
  })

  it('resolves the target height from whichever field was typed', () => {
    expect(
      resolveTargetHeight({ field: 'height', value: 12.6 }, 'past', 100)
    ).toBe(13)
    expect(
      resolveTargetHeight({ field: 'blocks', value: 10 }, 'past', 100)
    ).toBe(90)
    expect(
      resolveTargetHeight({ field: 'hours', value: 1 }, 'future', 100)
    ).toBe(106)
  })

  it('caps the target so its estimated date stays valid', () => {
    expect(
      resolveTargetHeight({ field: 'height', value: 1e16 }, 'future', 100)
    ).toBe(MAX_TARGET_HEIGHT)
    expect(
      resolveTargetHeight({ field: 'years', value: 1e9 }, 'future', 100)
    ).toBe(MAX_TARGET_HEIGHT)
    const view = buildTimeConversion(
      { field: 'blocks', value: 1e16 },
      'future',
      TIP
    )
    expect(Number.isNaN(view.estimatedDate.getTime())).toBe(false)
  })

  it('starts at the tip with every distance at zero', () => {
    const view = buildTimeConversion(null, 'future', TIP)
    expect(view.isTip).toBe(true)
    expect(view.targetHeight).toBe(TIP.height)
    expect(view.values.days).toBe(0)
  })

  it('keeps the typed value and derives the rest', () => {
    const view = buildTimeConversion(
      { field: 'minutes', value: 7 },
      'future',
      TIP
    )
    expect(view.values.minutes).toBe(7)
    expect(view.values.blocks).toBe(1)
    expect(view.values.height).toBe(TIP.height + 1)
  })

  it('takes the direction from a typed height', () => {
    const view = buildTimeConversion(
      { field: 'height', value: TIP.height - 144 },
      'future',
      TIP
    )
    expect(view.direction).toBe('past')
    expect(view.values.days).toBe(1)
  })
})
