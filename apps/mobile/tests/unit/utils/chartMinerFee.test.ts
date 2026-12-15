import { COINBASE_PREV_TXID } from '@/constants/btc'
import { chartMinerFee } from '@/utils/chartMinerFee'

const TXID = 'ab'.repeat(32)

function input(value: number, valueIsKnown = true, txid = TXID) {
  return { txid, value, valueIsKnown }
}

describe('chartMinerFee', () => {
  it('returns inputs minus outputs', () => {
    expect(chartMinerFee([input(1000), input(500)], 1200)).toBe(300)
  })

  it('shows no fee for a coinbase transaction', () => {
    expect(
      chartMinerFee([input(312_500_000, true, COINBASE_PREV_TXID)], 312_500_000)
    ).toBeUndefined()
  })

  it('shows no fee when an input value is unknown', () => {
    expect(
      chartMinerFee([input(1000), input(500, false)], 1200)
    ).toBeUndefined()
  })

  it('shows no fee when outputs exceed inputs', () => {
    expect(chartMinerFee([input(1000)], 1001)).toBeUndefined()
  })

  it('shows no fee without inputs', () => {
    expect(chartMinerFee([], 0)).toBeUndefined()
  })
})
