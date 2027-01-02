import {
  SANKEY_BAND_HEIGHT_MAX_PX,
  SANKEY_BAND_HEIGHT_MIN_PX,
  SANKEY_BLOCK_TX_STRIP_MAX_PX,
  SANKEY_BLOCK_TX_STRIP_PX_PER_BYTE,
  SANKEY_RIBBON_DUST_MIN_PX
} from '@/constants/sankey'

import { logAttenuation } from './math'

export type SankeyRibbonPlan = {
  bandHeightByBlockId: ReadonlyMap<string, number>
  linkWidthByKey: ReadonlyMap<string, number>
  nodeWidthById: ReadonlyMap<string, number>
}

export type RibbonNode = {
  id: string
  type: string
  value?: number
}

export type RibbonLink = {
  source: string
  target: string
  value: number
}

export function linkRibbonKey(source: string, target: string): string {
  return `${source}\u001E${target}`
}

export function totalThroughputToBandHeight(totalValue: number): number {
  if (totalValue <= 0) {
    return SANKEY_BAND_HEIGHT_MIN_PX
  }
  const raw = logAttenuation(totalValue)
  return Math.min(
    Math.max(raw, SANKEY_BAND_HEIGHT_MIN_PX),
    SANKEY_BAND_HEIGHT_MAX_PX
  )
}

export function txSizeToBlockStripHeight(txSize?: number): number {
  const rawHeight = txSize ? txSize * SANKEY_BLOCK_TX_STRIP_PX_PER_BYTE : 0
  return Math.min(
    Math.max(rawHeight, SANKEY_BAND_HEIGHT_MIN_PX),
    SANKEY_BLOCK_TX_STRIP_MAX_PX
  )
}

export function linearShareWidths(
  values: readonly number[],
  totalPx: number,
  minRibbonPx = 0
): number[] {
  const n = values.length
  if (n === 0) {
    return []
  }
  if (totalPx <= 0) {
    return values.map(() => 0)
  }

  const sum = values.reduce((acc, v) => acc + v, 0)
  if (sum <= 0) {
    const uniform = totalPx / n
    return values.map(() => uniform)
  }

  const rawWidths = values.map((v) => (v / sum) * totalPx)
  const minClamped =
    minRibbonPx > 0 ? rawWidths.map((w) => Math.max(w, minRibbonPx)) : rawWidths

  const scaledSum = minClamped.reduce((acc, w) => acc + w, 0)
  if (scaledSum <= 0) {
    return minClamped
  }

  if (Math.abs(scaledSum - totalPx) > 1e-6) {
    return minClamped.map((w) => (w / scaledSum) * totalPx)
  }
  return minClamped
}

export function buildSankeyRibbonPlan(
  nodes: readonly RibbonNode[],
  links: readonly RibbonLink[]
): SankeyRibbonPlan {
  const linkWidthByKey = new Map<string, number>()
  const bandHeightByBlockId = new Map<string, number>()
  const nodeWidthById = new Map<string, number>()

  const blocks = nodes.filter((n) => n.type === 'block')

  for (const block of blocks) {
    const inputLinks = links.filter((l) => l.target === block.id)
    const outputLinks = links.filter((l) => l.source === block.id)

    const sumIn = inputLinks.reduce((s, l) => s + l.value, 0)
    const sumOut = outputLinks.reduce((s, l) => s + l.value, 0)
    const throughput = Math.max(sumIn, sumOut, block.value ?? 0)

    const H = totalThroughputToBandHeight(throughput)
    bandHeightByBlockId.set(block.id, H)

    const inputBandHeight = throughput > 0 ? (H * sumIn) / throughput : H
    const inputWidths = linearShareWidths(
      inputLinks.map((l) => l.value),
      inputBandHeight,
      SANKEY_RIBBON_DUST_MIN_PX
    )
    for (let i = 0; i < inputLinks.length; i += 1) {
      const l = inputLinks[i]
      linkWidthByKey.set(linkRibbonKey(l.source, l.target), inputWidths[i] ?? 0)
    }

    const outputBandHeight = throughput > 0 ? (H * sumOut) / throughput : H
    const outputWidths = linearShareWidths(
      outputLinks.map((l) => l.value),
      outputBandHeight,
      SANKEY_RIBBON_DUST_MIN_PX
    )
    for (let i = 0; i < outputLinks.length; i += 1) {
      const l = outputLinks[i]
      linkWidthByKey.set(
        linkRibbonKey(l.source, l.target),
        outputWidths[i] ?? 0
      )
    }
  }

  for (const node of nodes) {
    if (node.type === 'block') {
      continue
    }
    const incoming = links.filter((l) => l.target === node.id)
    const outgoing = links.filter((l) => l.source === node.id)
    const sumInW = incoming.reduce(
      (acc, l) =>
        acc + (linkWidthByKey.get(linkRibbonKey(l.source, l.target)) ?? 0),
      0
    )
    const sumOutW = outgoing.reduce(
      (acc, l) =>
        acc + (linkWidthByKey.get(linkRibbonKey(l.source, l.target)) ?? 0),
      0
    )
    const nodeW =
      sumInW > 0 && sumOutW > 0
        ? (sumInW + sumOutW) / 2
        : Math.max(sumInW, sumOutW)
    if (nodeW > 0) {
      nodeWidthById.set(node.id, nodeW)
    }
  }

  return { bandHeightByBlockId, linkWidthByKey, nodeWidthById }
}

export function ribbonWidthForLink(
  plan: SankeyRibbonPlan,
  sourceId: string,
  targetId: string
): number {
  return plan.linkWidthByKey.get(linkRibbonKey(sourceId, targetId)) ?? 0
}

export function ribbonEndWidthsForLink(
  plan: SankeyRibbonPlan,
  source: { id: string; type: string },
  target: { id: string; type: string }
): { sourceWidth: number; targetWidth: number } {
  const linkW = ribbonWidthForLink(plan, source.id, target.id)
  const sourceWidth =
    source.type === 'block'
      ? linkW
      : (plan.nodeWidthById.get(source.id) ?? linkW)
  const targetWidth =
    target.type === 'block'
      ? linkW
      : (plan.nodeWidthById.get(target.id) ?? linkW)
  return { sourceWidth, targetWidth }
}

type StackNode = {
  id: string
  y0?: number
  y1?: number
}

export function stackedRibbonOffsetBeforeLink(
  node: StackNode,
  isSource: boolean,
  currentLink: Pick<RibbonLink, 'source' | 'target'>,
  links: readonly Pick<RibbonLink, 'source' | 'target'>[],
  nodes: readonly StackNode[],
  plan: SankeyRibbonPlan
): number {
  const relevantLinks = links
    .filter((link) => {
      if (isSource) {
        return link.source === node.id
      }
      return link.target === node.id
    })
    .toSorted((a, b) => {
      const aNode = isSource
        ? nodes.find((n) => n.id === a.target)
        : nodes.find((n) => n.id === a.source)
      const bNode = isSource
        ? nodes.find((n) => n.id === b.target)
        : nodes.find((n) => n.id === b.source)

      const aY = isSource ? (aNode?.y0 ?? 0) : (aNode?.y1 ?? 0)
      const bY = isSource ? (bNode?.y0 ?? 0) : (bNode?.y1 ?? 0)

      return aY - bY
    })

  const currentLinkIndex = relevantLinks.findIndex((link) =>
    isSource
      ? link.target === currentLink.target
      : link.source === currentLink.source
  )

  if (currentLinkIndex === -1) {
    return 0
  }
  return relevantLinks
    .slice(0, currentLinkIndex)
    .reduce(
      (acc, link) => acc + ribbonWidthForLink(plan, link.source, link.target),
      0
    )
}
