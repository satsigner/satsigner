import type { Output } from '@/types/models/Output'
import type { Utxo } from '@/types/models/Utxo'
import { checkDraftPrivacy } from '@/utils/privacy/draftPrivacy'
import {
  ABSURD_FEE_RATE,
  DUST_LIMIT
} from '@/utils/privacy/preBroadcastChecklist'

const OWN_ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
const RECIPIENT_ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'
const REUSED_ADDRESS = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'

const OUTPOINT =
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:0'

function makeInput(overrides: Partial<Utxo> = {}): Utxo {
  return {
    addressTo: OWN_ADDRESS,
    keychain: 'internal',
    txid: 'a'.repeat(64),
    value: 100_000,
    vout: 0,
    ...overrides
  }
}

function makeOutput(overrides: Partial<Output> = {}): Output {
  return {
    amount: 50_000,
    label: '',
    localId: 'out-1',
    to: RECIPIENT_ADDRESS,
    ...overrides
  }
}

function checkDraft(
  overrides: Partial<Parameters<typeof checkDraftPrivacy>[0]> = {}
) {
  return checkDraftPrivacy({
    fee: 1000,
    fees: null,
    inputs: new Map([[OUTPOINT, makeInput()]]),
    outputTxCounts: null,
    outputs: [makeOutput()],
    rbf: true,
    status: 'unsigned',
    timeLock: 0,
    vsize: 200,
    ...overrides
  })
}

describe('checkDraftPrivacy', () => {
  it('scores the draft transaction', () => {
    const { result } = checkDraft()

    expect(result.score).toBeGreaterThanOrEqual(0)
    expect(result.score).toBeLessThanOrEqual(100)
    expect(result.grade).toBeDefined()
  })

  it('reports the fee rate of the draft', () => {
    const { checklist } = checkDraft({ fee: 2000, vsize: 200 })

    expect(checklist.feeRate).toBe(10)
  })

  it('flags an unsigned draft', () => {
    const { checklist } = checkDraft({ status: 'unsigned' })

    expect(checklist.safety.map((item) => item.id)).toStrictEqual(
      expect.arrayContaining(['unsigned', 'signatures-later'])
    )
  })

  it('flags a partially signed draft', () => {
    const { checklist } = checkDraft({ status: 'partial' })

    expect(checklist.safety.map((item) => item.id)).toContain('partial')
  })

  it('does not flag a finalized draft as unsigned', () => {
    const { checklist } = checkDraft({ status: 'signed' })

    const ids = checklist.safety.map((item) => item.id)
    expect(ids).not.toContain('unsigned')
    expect(ids).not.toContain('signatures-later')
  })

  it('flags rbf when the draft signals it', () => {
    const { checklist } = checkDraft({ rbf: true })

    expect(checklist.safety.map((item) => item.id)).toContain('rbf-on')
  })

  it('flags missing rbf when the draft does not signal it', () => {
    const { checklist } = checkDraft({ rbf: false })

    expect(checklist.safety.map((item) => item.id)).toContain('rbf-off')
  })

  it('flags a zero locktime', () => {
    const { checklist } = checkDraft({ timeLock: 0 })

    expect(checklist.safety.map((item) => item.id)).toContain('locktime-none')
  })

  it('does not flag a set locktime', () => {
    const { checklist } = checkDraft({ timeLock: 800_000 })

    expect(checklist.safety.map((item) => item.id)).not.toContain(
      'locktime-none'
    )
  })

  it('flags a dust output', () => {
    const { checklist } = checkDraft({
      outputs: [makeOutput({ amount: DUST_LIMIT - 1 })]
    })

    expect(checklist.safety.map((item) => item.id)).toContain('dust')
  })

  it('flags an absurd fee rate', () => {
    const { checklist } = checkDraft({
      fee: ABSURD_FEE_RATE * 200 + 1,
      vsize: 200
    })

    expect(checklist.safety.map((item) => item.id)).toContain('fee-absurd')
  })

  it('warns about a fee rate far above the recommended fastest fee', () => {
    const { checklist } = checkDraft({
      fee: 40 * 200,
      fees: {
        economyFee: 1,
        fastestFee: 10,
        halfHourFee: 5,
        hourFee: 3,
        minimumFee: 1
      },
      outputs: [makeOutput({ amount: 500_000 })],
      vsize: 200
    })

    expect(checklist.safety.map((item) => item.id)).toContain('fee-high')
  })

  it('warns about a fee rate below the economy fee', () => {
    const { checklist } = checkDraft({
      fee: 200,
      fees: {
        economyFee: 5,
        fastestFee: 10,
        halfHourFee: 8,
        hourFee: 6,
        minimumFee: 1
      },
      vsize: 200
    })

    expect(checklist.safety.map((item) => item.id)).toContain('fee-low')
  })

  it('flags an output paying an address that was already used', () => {
    const { checklist } = checkDraft({
      outputTxCounts: new Map([[REUSED_ADDRESS, 3]]),
      outputs: [makeOutput({ to: REUSED_ADDRESS })]
    })

    const reused = checklist.safety.find((item) => item.id === 'reused-output')
    expect(reused?.params).toStrictEqual({ count: 1 })
  })

  it('reveals at most five negative findings, worst first', () => {
    const { checklist } = checkDraft({
      inputs: new Map([
        [OUTPOINT, makeInput()],
        [`${'b'.repeat(64)}:0`, makeInput({ txid: 'b'.repeat(64) })],
        [`${'c'.repeat(64)}:0`, makeInput({ txid: 'c'.repeat(64) })]
      ])
    })

    expect(checklist.reveals.length).toBeLessThanOrEqual(5)
    for (const finding of checklist.reveals) {
      expect(finding.scoreImpact).toBeLessThan(0)
    }
  })
})
