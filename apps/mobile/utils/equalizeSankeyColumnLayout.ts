/**
 * After d3-sankey layout, redistribute each column so stacked nodes share the
 * same vertical gap and equal row height (flow-sized node heights look uneven).
 */

type DepthHNode = {
  depthH: number
  y0?: number
  y1?: number
}

/** Vertical space needed to stack `n` rows with fixed gap (equalizeSankeyColumnsByDepthH). */
export function minSankeyStackedColumnInnerHeightPx(
  maxNodesInAnyColumn: number,
  minSlotPx: number,
  gapPx: number
): number {
  const n = Math.max(1, Math.floor(maxNodesInAnyColumn))
  return n * minSlotPx + Math.max(0, n - 1) * gapPx
}

/** Inner height at which equalizeSankeyColumnsByDepthH puts stacked rows at least `minRowPitchPx` apart, top to top. */
export function minSankeyColumnInnerHeightForRowPitchPx(
  rowCount: number,
  minRowPitchPx: number,
  minSlotPx: number,
  gapPx: number
): number {
  const n = Math.max(1, Math.floor(rowCount))
  return Math.max(
    minSankeyStackedColumnInnerHeightPx(n, minSlotPx, gapPx),
    n * minRowPitchPx - gapPx
  )
}

export function equalizeSankeyColumnsByDepthH<T extends DepthHNode>(
  nodes: T[],
  extentTop: number,
  extentBottom: number,
  requestedGapPx: number,
  minSlotHeightPx: number
): void {
  const H = extentBottom - extentTop
  if (H <= 0 || nodes.length === 0) {
    return
  }

  const gapRequest = Math.max(0, requestedGapPx)

  const byDepth = new Map<number, T[]>()
  for (const node of nodes) {
    const d = node.depthH
    const existing = byDepth.get(d)
    if (existing) {
      existing.push(node)
    } else {
      byDepth.set(d, [node])
    }
  }

  for (const [, col] of byDepth) {
    col.sort((a, b) => (a.y0 ?? 0) - (b.y0 ?? 0))
    const n = col.length

    if (n === 1) {
      const [node] = col
      const prevSpan = (node.y1 ?? 0) - (node.y0 ?? 0)
      const rawH = Math.max(prevSpan, minSlotHeightPx)
      const h = Math.min(rawH, H)
      const y0 = extentTop + (H - h) / 2
      node.y0 = y0
      node.y1 = y0 + h
      continue
    }

    const { gap, slotH } = computeSlotMetrics(H, n, gapRequest, minSlotHeightPx)

    for (let i = 0; i < n; i += 1) {
      const node = col[i]
      const y0 = extentTop + i * (slotH + gap)
      node.y0 = y0
      node.y1 = y0 + slotH
    }
  }
}

function computeSlotMetrics(
  H: number,
  n: number,
  gapRequest: number,
  minSlotHeightPx: number
): { gap: number; slotH: number } {
  const initialSlot = (H - (n - 1) * gapRequest) / n
  if (initialSlot >= minSlotHeightPx || n <= 1) {
    if (initialSlot < 0) {
      return { gap: 0, slotH: H / n }
    }
    return { gap: gapRequest, slotH: initialSlot }
  }
  const adjustedGap = Math.max(0, (H - n * minSlotHeightPx) / (n - 1))
  const adjustedSlot = (H - (n - 1) * adjustedGap) / n
  if (adjustedSlot < 0) {
    return { gap: 0, slotH: H / n }
  }
  return { gap: adjustedGap, slotH: adjustedSlot }
}
