import {
  NODE_WIDTH,
  SANKEY_BAND_HEIGHT_MIN_PX,
  SANKEY_CURRENT_TX_EXTENT_MIN_INNER_HEIGHT_PX,
  SANKEY_DIAGRAM_NODE_PADDING_PX,
  SANKEY_EQUAL_ROW_MIN_SLOT_PX,
  SANKEY_HISTORY_BLOCK_HEADER_CLEARANCE_PX,
  SANKEY_HISTORY_COLUMN_STEP_PX,
  SANKEY_HISTORY_DEFAULT_TOP_PX,
  SANKEY_HISTORY_EXTENT_BOTTOM_MARGIN_PX,
  SANKEY_HISTORY_EXTENT_HEIGHT_GROWTH_RATIO,
  SANKEY_HISTORY_TRAILING_TEXT_PADDING_PX,
  SANKEY_HISTORY_VIEWPORT_INSET_PX
} from '@/constants/sankey'
import {
  minSankeyColumnInnerHeightForRowPitchPx,
  minSankeyStackedColumnInnerHeightPx
} from '@/utils/equalizeSankeyColumnLayout'
import { getSankeyExtentTopPx } from '@/utils/sankeyExtent'
import {
  buildSankeyRibbonPlan,
  txSizeToBlockStripHeight
} from '@/utils/sankeyFlowWidths'
import type { RibbonLink, RibbonNode } from '@/utils/sankeyFlowWidths'

type HistoryDepthNode = {
  depthH: number
  x0?: number
}

type HistoryLayoutNode = HistoryDepthNode &
  RibbonNode & {
    ioData?: { txSize?: number }
  }

export type SankeyHistoryLayoutMetrics = {
  extentBottom: number
  extentLeft: number
  extentRight: number
  extentTop: number
  maxDepthH: number
  maxNodesInAnyColumn: number
}

type ComputeHistoryMetricsInput = {
  links: readonly RibbonLink[]
  nodes: readonly HistoryLayoutNode[]
  overlayHeaderHeight?: number
  viewportHeight: number
  viewportWidth: number
}

function countNodesByDepthH(nodes: readonly HistoryDepthNode[]) {
  const counts = new Map<number, number>()
  for (const { depthH } of nodes) {
    counts.set(depthH, (counts.get(depthH) ?? 0) + 1)
  }
  return counts
}

function getTallestBlockByDepthH(
  nodes: readonly HistoryLayoutNode[],
  links: readonly RibbonLink[]
) {
  const { bandHeightByBlockId } = buildSankeyRibbonPlan(nodes, links)
  const tallest = new Map<number, number>()
  for (const node of nodes.filter(({ type }) => type === 'block')) {
    const blockHeight = Math.max(
      bandHeightByBlockId.get(node.id) ?? SANKEY_BAND_HEIGHT_MIN_PX,
      txSizeToBlockStripHeight(node.ioData?.txSize)
    )
    tallest.set(
      node.depthH,
      Math.max(tallest.get(node.depthH) ?? 0, blockHeight)
    )
  }
  return tallest
}

/**
 * Each block's height/time/txid metadata is drawn above it, so a block stacked
 * over another must end before that metadata starts.
 */
function getStackedBlocksMinInnerHeightPx(
  nodes: readonly HistoryLayoutNode[],
  links: readonly RibbonLink[],
  depthCounts: ReadonlyMap<number, number>
) {
  const heights = [...getTallestBlockByDepthH(nodes, links)].flatMap(
    ([depthH, blockHeight]) => {
      const rowCount = depthCounts.get(depthH) ?? 0
      if (rowCount < 2) {
        return []
      }
      return [
        minSankeyColumnInnerHeightForRowPitchPx(
          rowCount,
          blockHeight + SANKEY_HISTORY_BLOCK_HEADER_CLEARANCE_PX,
          SANKEY_EQUAL_ROW_MIN_SLOT_PX,
          SANKEY_DIAGRAM_NODE_PADDING_PX
        )
      ]
    }
  )
  return Math.max(0, ...heights)
}

function getPlacedX0s(nodes: readonly HistoryDepthNode[]) {
  return nodes.flatMap(({ x0 }) =>
    typeof x0 === 'number' && !Number.isNaN(x0) ? [x0] : []
  )
}

export function getSankeyHistoryExtentTopPx(overlayHeaderHeight?: number) {
  return (
    getSankeyExtentTopPx(overlayHeaderHeight, SANKEY_HISTORY_DEFAULT_TOP_PX) +
    SANKEY_HISTORY_BLOCK_HEADER_CLEARANCE_PX
  )
}

export function computeSankeyHistoryLayoutMetrics({
  links,
  nodes,
  overlayHeaderHeight,
  viewportHeight,
  viewportWidth
}: ComputeHistoryMetricsInput): SankeyHistoryLayoutMetrics {
  const extentTop = getSankeyHistoryExtentTopPx(overlayHeaderHeight)
  const extentLeft = SANKEY_HISTORY_VIEWPORT_INSET_PX

  const depthCounts = countNodesByDepthH(nodes)
  const maxDepthH = Math.max(0, ...depthCounts.keys())
  const maxNodesInAnyColumn = Math.max(1, ...depthCounts.values())

  const safeViewportWidth = Math.max(1, viewportWidth)
  const minWidthForViewport = Math.max(
    NODE_WIDTH + 1,
    safeViewportWidth - SANKEY_HISTORY_VIEWPORT_INSET_PX * 2
  )
  const columnSpanWidth = Math.max(
    minWidthForViewport,
    maxDepthH * SANKEY_HISTORY_COLUMN_STEP_PX + NODE_WIDTH
  )
  const extentRight = extentLeft + columnSpanWidth

  const minStackedInnerHeight = minSankeyStackedColumnInnerHeightPx(
    maxNodesInAnyColumn,
    SANKEY_EQUAL_ROW_MIN_SLOT_PX,
    SANKEY_DIAGRAM_NODE_PADDING_PX
  )

  const availableViewportInnerHeight = Math.max(
    0,
    viewportHeight - extentTop - SANKEY_HISTORY_EXTENT_BOTTOM_MARGIN_PX
  )

  const innerHeight = Math.max(
    SANKEY_CURRENT_TX_EXTENT_MIN_INNER_HEIGHT_PX,
    minStackedInnerHeight,
    getStackedBlocksMinInnerHeightPx(nodes, links, depthCounts),
    Math.min(
      availableViewportInnerHeight,
      minStackedInnerHeight * SANKEY_HISTORY_EXTENT_HEIGHT_GROWTH_RATIO
    )
  )

  return {
    extentBottom: extentTop + innerHeight,
    extentLeft,
    extentRight,
    extentTop,
    maxDepthH,
    maxNodesInAnyColumn
  }
}

export function computeSankeyHistoryInitialXTranslation({
  maxDepthH,
  nodes,
  viewportWidth
}: {
  maxDepthH: number
  nodes: readonly HistoryDepthNode[]
  viewportWidth: number
}): number {
  if (viewportWidth <= 0 || nodes.length === 0) {
    return 0
  }

  const focusLevels = new Set(
    [maxDepthH, maxDepthH - 1, maxDepthH - 2].filter((level) => level >= 0)
  )

  const graphXs = getPlacedX0s(nodes)
  const graphMinX = Math.min(...graphXs)
  const graphMaxX = Math.max(...graphXs)
  const focusXs = getPlacedX0s(
    nodes.filter((node) => focusLevels.has(node.depthH))
  )
  const focusMinX = Math.min(...focusXs)
  const focusMaxX = Math.max(...focusXs)

  if (!Number.isFinite(graphMinX) || !Number.isFinite(graphMaxX)) {
    return 0
  }

  const totalGraphWidth =
    graphMaxX - graphMinX + NODE_WIDTH + SANKEY_HISTORY_TRAILING_TEXT_PADDING_PX
  if (totalGraphWidth <= viewportWidth) {
    const centeredOffset = (viewportWidth - totalGraphWidth) / 2
    return centeredOffset - graphMinX
  }

  if (!Number.isFinite(focusMinX) || !Number.isFinite(focusMaxX)) {
    return 0
  }

  const focusWidth =
    focusMaxX - focusMinX + NODE_WIDTH + SANKEY_HISTORY_TRAILING_TEXT_PADDING_PX
  if (focusWidth <= viewportWidth) {
    const centeredFocusLeft = (viewportWidth - focusWidth) / 2
    return centeredFocusLeft - focusMinX
  }

  // Right-align the current transaction's outputs (plus trailing label space)
  // inside the viewport so the tip transaction is immediately legible.
  const rightAlignedEdge =
    focusMaxX + NODE_WIDTH + SANKEY_HISTORY_TRAILING_TEXT_PADDING_PX
  return viewportWidth - SANKEY_HISTORY_VIEWPORT_INSET_PX - rightAlignedEdge
}
