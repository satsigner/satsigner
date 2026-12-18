import {
  BLOCK_WIDTH,
  LINK_MAX_WIDTH,
  NODE_WIDTH,
  SANKEY_BLOCK_TX_STRIP_PX_PER_BYTE
} from '@/constants/sankey'
import { getSankeyNodeHitBox } from '@/utils/sankeyNodeHitBox'

describe('getSankeyNodeHitBox', () => {
  it('spans the laid out row of a text node', () => {
    expect(
      getSankeyNodeHitBox({
        localId: 'out-1',
        type: 'text',
        x0: 40,
        y0: 100,
        y1: 164
      })
    ).toStrictEqual({
      height: 64,
      localId: 'out-1',
      width: NODE_WIDTH,
      x: 40,
      y: 100
    })
  })

  it('keeps a text node at least one pixel tall', () => {
    expect(
      getSankeyNodeHitBox({ type: 'text', x0: 0, y0: 50, y1: 50 }).height
    ).toBe(1)
  })

  it('centres a block node in the node band and sizes it from the tx size', () => {
    const txSize = 1000
    const hitBox = getSankeyNodeHitBox({
      ioData: { txSize },
      type: 'block',
      x0: 200,
      y0: 120
    })

    expect(hitBox).toStrictEqual({
      height: txSize * SANKEY_BLOCK_TX_STRIP_PX_PER_BYTE,
      localId: undefined,
      width: BLOCK_WIDTH,
      x: 200 + (NODE_WIDTH - BLOCK_WIDTH) / 2,
      y: 120
    })
  })

  it('gives a small or sizeless block node the minimum height', () => {
    expect(
      getSankeyNodeHitBox({ ioData: { txSize: 10 }, type: 'block' }).height
    ).toBe(LINK_MAX_WIDTH)
    expect(getSankeyNodeHitBox({ type: 'block' }).height).toBe(LINK_MAX_WIDTH)
    expect(
      getSankeyNodeHitBox({ ioData: { txSize: Number.NaN }, type: 'block' })
        .height
    ).toBe(LINK_MAX_WIDTH)
  })

  it('places nodes with missing or NaN coordinates at the origin', () => {
    const hitBox = getSankeyNodeHitBox({
      type: 'text',
      x0: Number.NaN,
      y0: undefined,
      y1: Number.NaN
    })

    expect(hitBox.x).toBe(0)
    expect(hitBox.y).toBe(0)
    expect(hitBox.height).toBe(1)
  })
})
