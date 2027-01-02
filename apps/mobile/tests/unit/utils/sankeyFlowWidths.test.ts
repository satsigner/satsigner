import {
  SANKEY_BAND_HEIGHT_MAX_PX,
  SANKEY_BAND_HEIGHT_MIN_PX,
  SANKEY_BLOCK_TX_STRIP_MAX_PX,
  SANKEY_BLOCK_TX_STRIP_PX_PER_BYTE,
  SANKEY_RIBBON_DUST_MIN_PX
} from '@/constants/sankey'
import {
  buildSankeyRibbonPlan,
  linearShareWidths,
  linkRibbonKey,
  ribbonEndWidthsForLink,
  ribbonWidthForLink,
  totalThroughputToBandHeight,
  txSizeToBlockStripHeight
} from '@/utils/sankeyFlowWidths'

describe('linearShareWidths', () => {
  it('splits budget proportionally', () => {
    const w = linearShareWidths([1000, 2000], 90)
    expect(w[0]).toBeCloseTo(30, 5)
    expect(w[1]).toBeCloseTo(60, 5)
    expect(w[0] + w[1]).toBeCloseTo(90, 5)
  })

  it('uses uniform split when values sum to zero', () => {
    const w = linearShareWidths([0, 0], 40)
    expect(w[0]).toBe(20)
    expect(w[1]).toBe(20)
  })

  it('rescales after dust floor so total matches budget', () => {
    const w = linearShareWidths([1, 999], 100, SANKEY_RIBBON_DUST_MIN_PX)
    expect(w[0] + w[1]).toBeCloseTo(100, 5)
    expect(w[0]).toBeLessThan(w[1])
    expect(w[0]).toBeGreaterThan(1)
  })
})

describe('totalThroughputToBandHeight', () => {
  it('clamps to sankey band range', () => {
    expect(totalThroughputToBandHeight(0)).toBe(SANKEY_BAND_HEIGHT_MIN_PX)
    const mid = totalThroughputToBandHeight(50_000)
    expect(mid).toBeGreaterThanOrEqual(SANKEY_BAND_HEIGHT_MIN_PX)
    expect(mid).toBeLessThanOrEqual(SANKEY_BAND_HEIGHT_MAX_PX)
  })
})

describe('txSizeToBlockStripHeight', () => {
  it('scales with tx size inside the strip range', () => {
    expect(txSizeToBlockStripHeight(500)).toBeCloseTo(
      500 * SANKEY_BLOCK_TX_STRIP_PX_PER_BYTE,
      5
    )
  })

  it('clamps to the band minimum and the strip maximum', () => {
    expect(txSizeToBlockStripHeight()).toBe(SANKEY_BAND_HEIGHT_MIN_PX)
    expect(txSizeToBlockStripHeight(100)).toBe(SANKEY_BAND_HEIGHT_MIN_PX)
    expect(txSizeToBlockStripHeight(100_000)).toBe(SANKEY_BLOCK_TX_STRIP_MAX_PX)
  })
})

describe('buildSankeyRibbonPlan', () => {
  it('assigns consistent widths for input and output sides of one block', () => {
    const nodes = [
      { id: '1', type: 'text', value: 1000 },
      { id: '2', type: 'text', value: 2000 },
      { id: 'b', type: 'block', value: 3000 },
      { id: '3', type: 'text', value: 2000 },
      { id: '4', type: 'text', value: 1000 }
    ]
    const links = [
      { source: '1', target: 'b', value: 1000 },
      { source: '2', target: 'b', value: 2000 },
      { source: 'b', target: '3', value: 2000 },
      { source: 'b', target: '4', value: 1000 }
    ]
    const plan = buildSankeyRibbonPlan(nodes, links)
    const H = plan.bandHeightByBlockId.get('b') ?? SANKEY_BAND_HEIGHT_MIN_PX

    const in1 = ribbonWidthForLink(plan, '1', 'b')
    const in2 = ribbonWidthForLink(plan, '2', 'b')
    expect(in1 + in2).toBeCloseTo(H, 5)
    expect(in1 / in2).toBeCloseTo(0.5, 5)

    const out3 = ribbonWidthForLink(plan, 'b', '3')
    const out4 = ribbonWidthForLink(plan, 'b', '4')
    expect(out3 + out4).toBeCloseTo(H, 5)

    expect(plan.linkWidthByKey.has(linkRibbonKey('1', 'b'))).toBe(true)
  })

  it('scales input ribbons smaller when inputs are less than outputs', () => {
    const nodes = [
      { id: '1', type: 'text', value: 1000 },
      { id: 'b', type: 'block', value: 1000 },
      { id: '2', type: 'text', value: 2000 },
      { id: '3', type: 'text', value: 1000 }
    ]
    const links = [
      { source: '1', target: 'b', value: 1000 },
      { source: 'b', target: '2', value: 2000 },
      { source: 'b', target: '3', value: 1000 }
    ]
    const plan = buildSankeyRibbonPlan(nodes, links)
    const H = plan.bandHeightByBlockId.get('b') ?? SANKEY_BAND_HEIGHT_MIN_PX

    const inputWidth = ribbonWidthForLink(plan, '1', 'b')
    const outputWidths =
      ribbonWidthForLink(plan, 'b', '2') + ribbonWidthForLink(plan, 'b', '3')

    expect(inputWidth).toBeCloseTo(H / 3, 5)
    expect(outputWidths).toBeCloseTo(H, 5)
    expect(inputWidth).toBeLessThan(outputWidths)
  })

  it('matches incoming and outgoing arm widths at shared intermediate nodes across hops', () => {
    const nodes = [
      { id: 'in-a', type: 'text', value: 100_000 },
      { id: 'b1', type: 'block', value: 100_000 },
      { id: 'shared', type: 'text', value: 10_000 },
      { id: 'change', type: 'text', value: 90_000 },
      { id: 'b2', type: 'block', value: 10_000 },
      { id: 'final', type: 'text', value: 10_000 }
    ]
    const links = [
      { source: 'in-a', target: 'b1', value: 100_000 },
      { source: 'b1', target: 'shared', value: 10_000 },
      { source: 'b1', target: 'change', value: 90_000 },
      { source: 'shared', target: 'b2', value: 10_000 },
      { source: 'b2', target: 'final', value: 10_000 }
    ]

    const plan = buildSankeyRibbonPlan(nodes, links)
    const [, b1Node, sharedNode, , b2Node] = nodes

    const incomingToShared = ribbonEndWidthsForLink(plan, b1Node, sharedNode)
    const outgoingFromShared = ribbonEndWidthsForLink(plan, sharedNode, b2Node)

    // At the shared intermediate node, the incoming target width equals the outgoing source width.
    expect(incomingToShared.targetWidth).toBeCloseTo(
      outgoingFromShared.sourceWidth,
      5
    )

    // At each block edge, the arm still keeps its exact block-stack width so ribbons sum to block band height.
    expect(incomingToShared.sourceWidth).toBeCloseTo(
      ribbonWidthForLink(plan, 'b1', 'shared'),
      5
    )
    expect(outgoingFromShared.targetWidth).toBeCloseTo(
      ribbonWidthForLink(plan, 'shared', 'b2'),
      5
    )
  })
})
