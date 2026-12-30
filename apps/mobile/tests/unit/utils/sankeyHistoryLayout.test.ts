import {
  NODE_WIDTH,
  SANKEY_CURRENT_TX_EXTENT_MIN_INNER_HEIGHT_PX,
  SANKEY_DIAGRAM_NODE_PADDING_PX,
  SANKEY_EQUAL_ROW_MIN_SLOT_PX,
  SANKEY_HISTORY_BLOCK_HEADER_CLEARANCE_PX,
  SANKEY_HISTORY_COLUMN_STEP_PX,
  SANKEY_HISTORY_DEFAULT_TOP_PX,
  SANKEY_HISTORY_EXTENT_HEIGHT_GROWTH_RATIO,
  SANKEY_HISTORY_TRAILING_TEXT_PADDING_PX,
  SANKEY_HISTORY_VIEWPORT_INSET_PX,
  SANKEY_OVERLAY_HEADER_GAP_PX
} from '@/constants/sankey'
import {
  equalizeSankeyColumnsByDepthH,
  minSankeyStackedColumnInnerHeightPx
} from '@/utils/equalizeSankeyColumnLayout'
import {
  totalThroughputToBandHeight,
  txSizeToBlockStripHeight
} from '@/utils/sankeyFlowWidths'
import {
  computeSankeyHistoryInitialXTranslation,
  computeSankeyHistoryLayoutMetrics,
  getSankeyHistoryExtentTopPx
} from '@/utils/sankeyHistoryLayout'

const FLOAT_TOLERANCE_PX = 1e-6

function textNode(id: string, depthH: number) {
  return { depthH, id, type: 'text', value: 0 }
}

function textNodes(depthHs: number[]) {
  return depthHs.map((depthH, index) => textNode(`node-${index}`, depthH))
}

function stackedBlockColumn(
  blockCount: number,
  blockValue: number,
  txSize?: number
) {
  const blocks = Array.from({ length: blockCount }, (_, index) => ({
    depthH: 1,
    id: `block-${index}`,
    ioData: { txSize },
    type: 'block',
    value: blockValue
  }))
  const inputs = blocks.map((_, index) => textNode(`vin-${index}`, 0))
  const links = blocks.map((block, index) => ({
    source: `vin-${index}`,
    target: block.id,
    value: blockValue
  }))
  return { blocks, links, nodes: [...inputs, ...blocks] }
}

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
      links: [],
      nodes: textNodes([0, 1, 2, 3, 4]),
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
    const metrics = computeSankeyHistoryLayoutMetrics({
      links: [],
      nodes: textNodes([0, 1, 4, 4, 4, 4, 4, 4, 4, 4]),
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
      links: [],
      nodes: textNodes([0, 1]),
      viewportHeight: 800,
      viewportWidth: 420
    })

    expect(metrics.extentRight - metrics.extentLeft).toBe(
      420 - SANKEY_HISTORY_VIEWPORT_INSET_PX * 2
    )
  })

  it('spaces stacked blocks so each one ends above the metadata of the block below', () => {
    const blockValue = 100_000_000
    const txSize = 2000
    const { blocks, links, nodes } = stackedBlockColumn(3, blockValue, txSize)
    const metrics = computeSankeyHistoryLayoutMetrics({
      links,
      nodes,
      viewportHeight: 700,
      viewportWidth: 390
    })

    const laidOutBlocks = blocks.map((block, index) => ({
      ...block,
      y0: index,
      y1: index + 1
    }))
    equalizeSankeyColumnsByDepthH(
      laidOutBlocks,
      metrics.extentTop,
      metrics.extentBottom,
      SANKEY_DIAGRAM_NODE_PADDING_PX,
      SANKEY_EQUAL_ROW_MIN_SLOT_PX
    )

    const blockHeight = Math.max(
      totalThroughputToBandHeight(blockValue),
      txSizeToBlockStripHeight(txSize)
    )
    const metadataRoomBelowEachBlock = laidOutBlocks
      .slice(1)
      .map(
        (block, index) =>
          (block.y0 ?? 0) - ((laidOutBlocks[index].y0 ?? 0) + blockHeight)
      )

    expect(metadataRoomBelowEachBlock).toHaveLength(2)
    for (const room of metadataRoomBelowEachBlock) {
      expect(room).toBeGreaterThanOrEqual(
        SANKEY_HISTORY_BLOCK_HEADER_CLEARANCE_PX - FLOAT_TOLERANCE_PX
      )
    }
  })

  it('keeps the viewport-fitted height when stacked blocks already clear their metadata', () => {
    const { links, nodes } = stackedBlockColumn(2, 1)
    const metrics = computeSankeyHistoryLayoutMetrics({
      links,
      nodes,
      viewportHeight: 700,
      viewportWidth: 390
    })

    const minStackedInnerHeight = minSankeyStackedColumnInnerHeightPx(
      2,
      SANKEY_EQUAL_ROW_MIN_SLOT_PX,
      SANKEY_DIAGRAM_NODE_PADDING_PX
    )
    expect(metrics.extentBottom - metrics.extentTop).toBeCloseTo(
      minStackedInnerHeight * SANKEY_HISTORY_EXTENT_HEIGHT_GROWTH_RATIO,
      5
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
