import { TAB_SEGMENTS } from '@/types/navigation/tabs'
import type { TabSegment } from '@/types/navigation/tabs'

export type SlideDirection = -1 | 0 | 1

export const SWIPE_DISTANCE_RATIO = 0.22
export const SWIPE_VELOCITY_THRESHOLD = 480
export const EDGE_RESISTANCE = 0.22

/**
 * Resolves the target tab when the user swipes horizontally.
 * Swiping left (negative translationX) moves forward (`index + 1`);
 * swiping right (positive translationX) moves backward (`index - 1`).
 */
export function getAdjacentTabSegment(
  current: TabSegment,
  translationX: number
): TabSegment | null {
  'worklet'
  const index = TAB_SEGMENTS.indexOf(current)
  if (index === -1) {
    return null
  }
  if (translationX < 0) {
    return TAB_SEGMENTS[index + 1] ?? null
  }
  if (translationX > 0) {
    return TAB_SEGMENTS[index - 1] ?? null
  }
  return null
}

/**
 * Returns the horizontal entry direction for the incoming tab:
 * `1` when moving right along the tab bar (incoming slides from right -> 0),
 * `-1` when moving left (incoming slides from left -> 0),
 * `0` when staying on the same tab.
 */
export function getTabSlideDirection(
  fromIndex: number,
  toIndex: number
): SlideDirection {
  'worklet'
  if (toIndex > fromIndex) {
    return 1
  }
  if (toIndex < fromIndex) {
    return -1
  }
  return 0
}

export function shouldCommitTabSwipe(
  translationX: number,
  velocityX: number,
  screenWidth: number
): boolean {
  'worklet'
  const distanceThreshold = Math.max(48, screenWidth * SWIPE_DISTANCE_RATIO)
  const sameDirectionVelocity =
    (translationX < 0 && velocityX < -SWIPE_VELOCITY_THRESHOLD) ||
    (translationX > 0 && velocityX > SWIPE_VELOCITY_THRESHOLD)
  return Math.abs(translationX) >= distanceThreshold || sameDirectionVelocity
}

export function applyEdgeRubberBand(
  translationX: number,
  hasPrevTab: boolean,
  hasNextTab: boolean
): number {
  'worklet'
  if (translationX > 0 && !hasPrevTab) {
    return translationX * EDGE_RESISTANCE
  }
  if (translationX < 0 && !hasNextTab) {
    return translationX * EDGE_RESISTANCE
  }
  return translationX
}
