import {
  applyEdgeRubberBand,
  computeIncomingSlideStart,
  EDGE_RESISTANCE,
  getAdjacentTabSegment,
  getTabSlideDirection,
  shouldCommitTabSwipe,
  tabSwipeIndicatorProgress
} from '@/utils/tabSwipe'

describe('tabSwipe', () => {
  describe('getAdjacentTabSegment', () => {
    it('resolves next tab when swiping left (negative translationX)', () => {
      expect(getAdjacentTabSegment('(explorer)', -80)).toBe('(signer)')
      expect(getAdjacentTabSegment('(signer)', -80)).toBe('(converter)')
      expect(getAdjacentTabSegment('(converter)', -80)).toBeNull()
    })

    it('resolves previous tab when swiping right (positive translationX)', () => {
      expect(getAdjacentTabSegment('(converter)', 80)).toBe('(signer)')
      expect(getAdjacentTabSegment('(signer)', 80)).toBe('(explorer)')
      expect(getAdjacentTabSegment('(explorer)', 80)).toBeNull()
    })

    it('returns null when translationX is zero', () => {
      expect(getAdjacentTabSegment('(signer)', 0)).toBeNull()
    })
  })

  describe('getTabSlideDirection', () => {
    it('returns 1 when moving forward, -1 when moving backward, 0 when unchanged', () => {
      expect(getTabSlideDirection(0, 1)).toBe(1)
      expect(getTabSlideDirection(1, 2)).toBe(1)
      expect(getTabSlideDirection(2, 1)).toBe(-1)
      expect(getTabSlideDirection(2, 0)).toBe(-1)
      expect(getTabSlideDirection(1, 1)).toBe(0)
    })
  })

  describe('shouldCommitTabSwipe', () => {
    it('commits when distance exceeds threshold', () => {
      expect(shouldCommitTabSwipe(-100, 0, 400)).toBe(true)
      expect(shouldCommitTabSwipe(100, 0, 400)).toBe(true)
      expect(shouldCommitTabSwipe(-30, 0, 400)).toBe(false)
    })

    it('commits on fast flick in the same direction', () => {
      expect(shouldCommitTabSwipe(-25, -600, 400)).toBe(true)
      expect(shouldCommitTabSwipe(25, 600, 400)).toBe(true)
      expect(shouldCommitTabSwipe(-25, 600, 400)).toBe(false)
    })
  })

  describe('applyEdgeRubberBand', () => {
    it('dampens overscroll beyond outer tabs', () => {
      expect(applyEdgeRubberBand(100, false, true)).toBe(100 * EDGE_RESISTANCE)
      expect(applyEdgeRubberBand(-100, true, false)).toBe(
        -100 * EDGE_RESISTANCE
      )
      expect(applyEdgeRubberBand(-100, false, true)).toBe(-100)
      expect(applyEdgeRubberBand(100, true, false)).toBe(100)
    })
  })

  describe('tabSwipeIndicatorProgress', () => {
    it('moves the indicator continuously with drag progress', () => {
      expect(tabSwipeIndicatorProgress(1, -200, 400)).toBe(1.5)
      expect(tabSwipeIndicatorProgress(1, 200, 400)).toBe(0.5)
      expect(tabSwipeIndicatorProgress(1, 0, 400)).toBe(1)
    })

    it('clamps to valid tab bounds', () => {
      expect(tabSwipeIndicatorProgress(0, 200, 400)).toBe(0)
      expect(tabSwipeIndicatorProgress(2, -200, 400)).toBe(2)
    })
  })

  describe('computeIncomingSlideStart', () => {
    it('falls back to ratio offset for tab bar taps', () => {
      expect(computeIncomingSlideStart(1, null, 400, 0.16)).toBe(64)
      expect(computeIncomingSlideStart(-1, null, 400, 0.16)).toBe(-64)
      expect(computeIncomingSlideStart(0, null, 400, 0.16)).toBe(0)
    })

    it('continues from the remaining distance after a swipe hand-off', () => {
      expect(computeIncomingSlideStart(1, -120, 400, 0.16)).toBe(280)
      expect(computeIncomingSlideStart(-1, 120, 400, 0.16)).toBe(-280)
      expect(computeIncomingSlideStart(1, -500, 400, 0.16)).toBe(0)
    })
  })
})
