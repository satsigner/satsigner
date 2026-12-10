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

/**
 * Maps a horizontal drag offset on the active tab to a continuous tab bar
 * indicator index in `[0, TAB_SEGMENTS.length - 1]`.
 */
export function tabSwipeIndicatorProgress(
  activeIndex: number,
  translationX: number,
  screenWidth: number,
  tabCount?: number
): number {
  'worklet'
  const count = tabCount ?? TAB_SEGMENTS.length
  if (screenWidth <= 0 || count <= 1) {
    return activeIndex
  }
  const delta = -translationX / screenWidth
  const raw = activeIndex + delta
  return Math.max(0, Math.min(count - 1, raw))
}

/**
 * Computes the starting X offset for the incoming tab when switching from an
 * interactive swipe, continuing smoothly from where the user released their
 * finger instead of jumping back to a fixed entry offset.
 */
export function computeIncomingSlideStart(
  direction: SlideDirection,
  handOffTranslationX: number | null,
  screenWidth: number,
  fallbackOffsetRatio: number
): number {
  'worklet'
  if (direction === 0 || screenWidth <= 0) {
    return 0
  }
  if (handOffTranslationX === null) {
    return Math.round(direction * screenWidth * fallbackOffsetRatio)
  }
  const draggedDistance = Math.min(screenWidth, Math.abs(handOffTranslationX))
  const remaining = Math.max(0, screenWidth - draggedDistance)
  return Math.round(direction * remaining)
}
