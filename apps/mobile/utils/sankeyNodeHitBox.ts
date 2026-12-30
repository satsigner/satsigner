import {
  BLOCK_WIDTH,
  LINK_MAX_WIDTH,
  NODE_WIDTH,
  SANKEY_BLOCK_TX_STRIP_PX_PER_BYTE
} from '@/constants/sankey'

type SankeyHitBoxNode = {
  type: string
  localId?: string
  ioData?: { txSize?: number }
  x0?: number
  y0?: number
  y1?: number
}

function coordinateOrZero(value?: number) {
  return value === undefined || Number.isNaN(value) ? 0 : value
}

export function getSankeyNodeHitBox(node: SankeyHitBoxNode) {
  const x0 = coordinateOrZero(node.x0)
  const y0 = coordinateOrZero(node.y0)

  if (node.type === 'block') {
    const txSize = node.ioData?.txSize
    const txStripHeight = txSize
      ? txSize * SANKEY_BLOCK_TX_STRIP_PX_PER_BYTE
      : 0
    return {
      height: Math.max(txStripHeight, LINK_MAX_WIDTH),
      localId: node.localId,
      width: BLOCK_WIDTH,
      x: x0 + (NODE_WIDTH - BLOCK_WIDTH) / 2,
      y: y0
    }
  }

  return {
    height: Math.max(coordinateOrZero(node.y1) - y0, 1),
    localId: node.localId,
    width: NODE_WIDTH,
    x: x0,
    y: y0
  }
}
