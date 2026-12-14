import { DEFAULT_TAB_SEGMENT, TAB_SEGMENTS } from '@/types/navigation/tabs'
import type { TabSegment } from '@/types/navigation/tabs'

export const TAB_BAR_ITEM_WIDTH = 100
export const TAB_BAR_INDICATOR_RADIUS = 5

const TAB_COUNT = TAB_SEGMENTS.length

export const TAB_POSITION_INPUT_RANGE = TAB_SEGMENTS.map((_, index) => index)

export function tabSegmentIndex(segment: TabSegment | undefined) {
  if (!segment) {
    return TAB_SEGMENTS.indexOf(DEFAULT_TAB_SEGMENT)
  }
  const index = TAB_SEGMENTS.indexOf(segment)
  return index === -1 ? TAB_SEGMENTS.indexOf(DEFAULT_TAB_SEGMENT) : index
}

export function tabIndicatorOffset(index: number, barWidth: number) {
  'worklet'
  if (barWidth <= 0) {
    return 0
  }
  const slot = barWidth / TAB_COUNT
  return index * slot + (slot - TAB_BAR_ITEM_WIDTH) / 2
}

export function tabIndicatorOutputRange(barWidth: number) {
  return TAB_POSITION_INPUT_RANGE.map((index) =>
    tabIndicatorOffset(index, barWidth)
  )
}

export function tabSelectionOutputRange(
  segmentIndex: number,
  activeValue = 1,
  inactiveValue = 0
) {
  return TAB_POSITION_INPUT_RANGE.map((index) =>
    index === segmentIndex ? activeValue : inactiveValue
  )
}
