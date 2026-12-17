import {
  NODE_WIDTH,
  SANKEY_CURRENT_TX_EXTENT_MIN_INNER_HEIGHT_PX,
  SANKEY_DIAGRAM_NODE_PADDING_PX,
  SANKEY_EQUAL_ROW_MIN_SLOT_PX,
  SANKEY_HISTORY_BLOCK_HEADER_CLEARANCE_PX,
  SANKEY_HISTORY_COLUMN_STEP_PX,
  SANKEY_HISTORY_DEFAULT_TOP_PX,
  SANKEY_HISTORY_EXTENT_BOTTOM_MARGIN_PX,
  SANKEY_HISTORY_TRAILING_TEXT_PADDING_PX,
  SANKEY_HISTORY_VIEWPORT_INSET_PX,
  SANKEY_OVERLAY_HEADER_GAP_PX
} from '@/constants/sankey'
import { minSankeyStackedColumnInnerHeightPx } from '@/utils/equalizeSankeyColumnLayout'

type HistoryDepthNode = {
  depthH: number
  x0?: number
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
  nodes: readonly HistoryDepthNode[]
  overlayHeaderHeight?: number
  viewportHeight: number
  viewportWidth: number
}

export function getSankeyHistoryExtentTopPx(overlayHeaderHeight?: number) {
  const baseTop =
    overlayHeaderHeight && overlayHeaderHeight > 0
      ? overlayHeaderHeight + SANKEY_OVERLAY_HEADER_GAP_PX
      : SANKEY_HISTORY_DEFAULT_TOP_PX

  return baseTop + SANKEY_HISTORY_BLOCK_HEADER_CLEARANCE_PX
}

export function computeSankeyHistoryLayoutMetrics({
  nodes,
  overlayHeaderHeight,
  viewportHeight,
  viewportWidth
}: ComputeHistoryMetricsInput): SankeyHistoryLayoutMetrics {
  const extentTop = getSankeyHistoryExtentTopPx(overlayHeaderHeight)
  const extentLeft = SANKEY_HISTORY_VIEWPORT_INSET_PX

  const depthCounts = new Map<number, number>()
  let maxDepthH = 0
  for (const node of nodes) {
    if (node.depthH > maxDepthH) {
      maxDepthH = node.depthH
    }
    depthCounts.set(node.depthH, (depthCounts.get(node.depthH) ?? 0) + 1)
  }

  const maxNodesInAnyColumn =
    depthCounts.size > 0 ? Math.max(...depthCounts.values()) : 1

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
    Math.min(availableViewportInnerHeight, minStackedInnerHeight * 1.35)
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

  let focusMinX = Infinity
  let focusMaxX = -Infinity
  let graphMinX = Infinity
  let graphMaxX = -Infinity

  for (const node of nodes) {
    if (typeof node.x0 !== 'number' || Number.isNaN(node.x0)) {
      continue
    }
    graphMinX = Math.min(graphMinX, node.x0)
    graphMaxX = Math.max(graphMaxX, node.x0)
    if (focusLevels.has(node.depthH)) {
      focusMinX = Math.min(focusMinX, node.x0)
      focusMaxX = Math.max(focusMaxX, node.x0)
    }
  }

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
