import {
  TAB_POSITION_INPUT_RANGE,
  tabIndicatorOffset,
  tabIndicatorOutputRange,
  tabSegmentIndex,
  tabSelectionOutputRange
} from '@/utils/tabBarIndicator'

describe('tabSegmentIndex', () => {
  it('maps each tab in bar order', () => {
    expect(tabSegmentIndex('(explorer)')).toBe(0)
    expect(tabSegmentIndex('(signer)')).toBe(1)
    expect(tabSegmentIndex('(converter)')).toBe(2)
  })

  it('falls back to the default tab when the segment is missing', () => {
    expect(tabSegmentIndex(undefined)).toBe(1)
  })
})

describe('tabIndicatorOffset', () => {
  it('centers the capsule in the active slot', () => {
    expect(tabIndicatorOffset(0, 390)).toBe(15)
    expect(tabIndicatorOffset(1, 390)).toBe(145)
    expect(tabIndicatorOffset(2, 390)).toBe(275)
  })

  it('stays put until the bar has been measured', () => {
    expect(tabIndicatorOffset(1, 0)).toBe(0)
  })
})

describe('tabIndicatorOutputRange', () => {
  it('maps each tab position to its centered slot offset', () => {
    expect(TAB_POSITION_INPUT_RANGE).toStrictEqual([0, 1, 2])
    expect(tabIndicatorOutputRange(390)).toStrictEqual([15, 145, 275])
    expect(tabIndicatorOutputRange(0)).toStrictEqual([0, 0, 0])
  })
})

describe('tabSelectionOutputRange', () => {
  it('peaks at the target segment index and falls to inactive elsewhere', () => {
    expect(tabSelectionOutputRange(0)).toStrictEqual([1, 0, 0])
    expect(tabSelectionOutputRange(1)).toStrictEqual([0, 1, 0])
    expect(tabSelectionOutputRange(2)).toStrictEqual([0, 0, 1])
    expect(tabSelectionOutputRange(1, 1, 0.55)).toStrictEqual([0.55, 1, 0.55])
    expect(tabSelectionOutputRange(2, 0, 1)).toStrictEqual([1, 1, 0])
  })
})
