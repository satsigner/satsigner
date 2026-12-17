import {
  NODE_WIDTH,
  SANKEY_CURRENT_TX_EXTENT_MIN_INNER_HEIGHT_PX,
  SANKEY_DIAGRAM_NODE_PADDING_PX,
  SANKEY_EQUAL_ROW_MIN_SLOT_PX,
  SANKEY_HISTORY_BLOCK_HEADER_CLEARANCE_PX,
  SANKEY_HISTORY_COLUMN_STEP_PX,
  SANKEY_HISTORY_DEFAULT_TOP_PX,
  SANKEY_HISTORY_TRAILING_TEXT_PADDING_PX,
  SANKEY_HISTORY_VIEWPORT_INSET_PX,
  SANKEY_OVERLAY_HEADER_GAP_PX
} from '@/constants/sankey'
import { minSankeyStackedColumnInnerHeightPx } from '@/utils/equalizeSankeyColumnLayout'
import {
  computeSankeyHistoryInitialXTranslation,
  computeSankeyHistoryLayoutMetrics,
  getSankeyHistoryExtentTopPx
} from '@/utils/sankeyHistoryLayout'

describe('getSankeyHistoryExtentTopPx', () => {
  it('adds block header clearance below a measured overlay header', () => {
    expect(getSankeyHistoryExtentTopPx(120)).toBe(
      120 +
        SANKEY_OVERLAY_HEADER_GAP_PX +
        SANKEY_HISTORY_BLOCK_HEADER_CLEARANCE_PX
    )
  })

  it('uses the standalone top inset plus block header clearance without an overlay header', () => {
    const expected =
      SANKEY_HISTORY_DEFAULT_TOP_PX + SANKEY_HISTORY_BLOCK_HEADER_CLEARANCE_PX
    expect(getSankeyHistoryExtentTopPx()).toBe(expected)
    expect(getSankeyHistoryExtentTopPx(0)).toBe(expected)
  })
})

describe('computeSankeyHistoryLayoutMetrics', () => {
  it('guarantees extentBottom stays below extentTop even for small graphs', () => {
    const metrics = computeSankeyHistoryLayoutMetrics({
      nodes: [
        { depthH: 0 },
        { depthH: 1 },
        { depthH: 2 },
        { depthH: 3 },
        { depthH: 4 }
      ],
      overlayHeaderHeight: 160,
      viewportHeight: 700,
      viewportWidth: 390
    })

    expect(metrics.extentTop).toBe(
      160 +
        SANKEY_OVERLAY_HEADER_GAP_PX +
        SANKEY_HISTORY_BLOCK_HEADER_CLEARANCE_PX
    )
    expect(metrics.extentBottom).toBeGreaterThan(metrics.extentTop)
    expect(metrics.extentBottom - metrics.extentTop).toBeGreaterThanOrEqual(
      SANKEY_CURRENT_TX_EXTENT_MIN_INNER_HEIGHT_PX
    )
    expect(metrics.extentRight - metrics.extentLeft).toBe(
      4 * SANKEY_HISTORY_COLUMN_STEP_PX + NODE_WIDTH
    )
  })

  it('expands vertical extent to fit dense columns without overlap', () => {
    const denseColumn = Array.from({ length: 8 }, () => ({ depthH: 4 }))
    const metrics = computeSankeyHistoryLayoutMetrics({
      nodes: [{ depthH: 0 }, { depthH: 1 }, ...denseColumn],
      viewportHeight: 600,
      viewportWidth: 390
    })

    const minNeeded = minSankeyStackedColumnInnerHeightPx(
      8,
      SANKEY_EQUAL_ROW_MIN_SLOT_PX,
      SANKEY_DIAGRAM_NODE_PADDING_PX
    )
    expect(metrics.extentBottom - metrics.extentTop).toBeGreaterThanOrEqual(
      minNeeded
    )
    expect(metrics.maxNodesInAnyColumn).toBe(8)
  })

  it('keeps extent width at least viewport width minus insets for shallow graphs', () => {
    const metrics = computeSankeyHistoryLayoutMetrics({
      nodes: [{ depthH: 0 }, { depthH: 1 }],
      viewportHeight: 800,
      viewportWidth: 420
    })

    expect(metrics.extentRight - metrics.extentLeft).toBe(
      420 - SANKEY_HISTORY_VIEWPORT_INSET_PX * 2
    )
  })
})

describe('computeSankeyHistoryInitialXTranslation', () => {
  it('centers the whole graph when it fits within the viewport', () => {
    const nodes = [
      { depthH: 0, x0: 16 },
      { depthH: 1, x0: 120 },
      { depthH: 2, x0: 224 }
    ]
    const viewportWidth = 500
    const translation = computeSankeyHistoryInitialXTranslation({
      maxDepthH: 2,
      nodes,
      viewportWidth
    })

    const totalWidth =
      224 - 16 + NODE_WIDTH + SANKEY_HISTORY_TRAILING_TEXT_PADDING_PX
    expect(translation).toBeCloseTo((viewportWidth - totalWidth) / 2 - 16, 5)
  })

  it('right-aligns the tip transaction with trailing label room on deep histories', () => {
    const nodes = [
      { depthH: 0, x0: 16 },
      { depthH: 1, x0: 196 },
      { depthH: 2, x0: 376 },
      { depthH: 3, x0: 556 },
      { depthH: 4, x0: 736 }
    ]
    const viewportWidth = 390
    const translation = computeSankeyHistoryInitialXTranslation({
      maxDepthH: 4,
      nodes,
      viewportWidth
    })

    const rightEdge = 736 + NODE_WIDTH + SANKEY_HISTORY_TRAILING_TEXT_PADDING_PX
    expect(rightEdge + translation).toBeCloseTo(
      viewportWidth - SANKEY_HISTORY_VIEWPORT_INSET_PX,
      5
    )
  })

  it('returns 0 when viewport width is non-positive or nodes are empty', () => {
    expect(
      computeSankeyHistoryInitialXTranslation({
        maxDepthH: 4,
        nodes: [],
        viewportWidth: 390
      })
    ).toBe(0)
    expect(
      computeSankeyHistoryInitialXTranslation({
        maxDepthH: 4,
        nodes: [{ depthH: 0, x0: 16 }],
        viewportWidth: 0
      })
    ).toBe(0)
  })
})
