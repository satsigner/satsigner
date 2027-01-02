import { isRbfSignaling } from '@/utils/privacy/heuristics/tx-utils'

import { makeVin, makeCoinbaseVin } from '../fixtures/txFactory'

describe('isRbfSignaling', () => {
  it('is true when a regular input has nSequence < 0xfffffffe', () => {
    expect(isRbfSignaling([makeVin({ sequence: 0xff_ff_ff_fd })])).toBe(true)
  })

  it('is false for final / anti-fee-sniping sequences', () => {
    expect(
      isRbfSignaling([
        makeVin({ sequence: 0xff_ff_ff_fe }),
        makeVin({ sequence: 0xff_ff_ff_ff })
      ])
    ).toBe(false)
  })

  it("ignores the coinbase input's sequence", () => {
    expect(isRbfSignaling([{ ...makeCoinbaseVin(), sequence: 0 }])).toBe(false)
  })
})
