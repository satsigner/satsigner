import { analyzeChangeDetection } from '@/utils/privacy/heuristics/change-detection'

import {
  makeTx,
  makeVin,
  makeVout,
  resetAddrCounter
} from '../fixtures/txFactory'

beforeEach(() => resetAddrCounter())

const wpkh = (address: string, value: number) => ({
  scriptpubkey: '',
  scriptpubkey_address: address,
  scriptpubkey_asm: '',
  scriptpubkey_type: 'v0_p2wpkh',
  value
})

function signalVote(
  tx: ReturnType<typeof makeTx>,
  key: string
): number | undefined {
  const f = analyzeChangeDetection(tx).findings.find(
    (f) => f.id === 'h2-change-detected'
  )
  if (!f) {
    return undefined
  }
  const details = JSON.parse(f.params!.signalDetails as string) as {
    key: string
    votedOutput: number
  }[]
  return details.find((d) => d.key === key)?.votedOutput
}

describe('analyzeChangeDetection - degenerate 1-in/1-out', () => {
  it('does not throw when the only output is OP_RETURN', () => {
    const tx = makeTx({
      vin: [makeVin()],
      vout: [
        makeVout({
          scriptpubkey: '6a04deadbeef',
          scriptpubkey_address: undefined,
          scriptpubkey_type: 'op_return',
          value: 0
        })
      ]
    })
    const { findings } = analyzeChangeDetection(tx)
    expect(findings.find((f) => f.id === 'h2-sweep')).toBeUndefined()
  })

  it('does not throw when the only output has no address (bare P2PK)', () => {
    const tx = makeTx({
      vin: [makeVin()],
      vout: [
        makeVout({
          scriptpubkey_address: undefined,
          scriptpubkey_type: 'p2pk',
          value: 99_000
        })
      ]
    })
    expect(() => analyzeChangeDetection(tx)).not.toThrow()
  })
})

describe('unnecessary input change signal', () => {
  it('votes the output smaller than the smallest input as change (Bitcoin wiki example)', () => {
    // Inputs 2 + 3 BTC, outputs ~4 + ~1 BTC. Paying 1 BTC with 4 BTC change
    // would not have needed the 2 BTC input, so the ~1 BTC output is change.
    const tx = makeTx({
      fee: 1500,
      vin: [
        makeVin({ prevout: wpkh('bc1qin1', 200_000_000) }),
        makeVin({ prevout: wpkh('bc1qin2', 300_000_000) })
      ],
      vout: [
        makeVout({ scriptpubkey_address: 'bc1qouta', value: 399_998_123 }),
        makeVout({ scriptpubkey_address: 'bc1qoutb', value: 100_000_377 })
      ]
    })
    expect(signalVote(tx, 'unnecessary_input')).toBe(1)
  })

  it('uses the smallest input, not the largest, with 3+ inputs', () => {
    // Inputs 3 + 1 + 1 BTC, outputs ~3.5 + ~1.5 BTC. Neither output is below
    // the smallest input, so both interpretations needed every input.
    const tx = makeTx({
      fee: 1500,
      vin: [
        makeVin({ prevout: wpkh('bc1qin1', 300_000_000) }),
        makeVin({ prevout: wpkh('bc1qin2', 100_000_000) }),
        makeVin({ prevout: wpkh('bc1qin3', 100_000_000) })
      ],
      vout: [
        makeVout({ scriptpubkey_address: 'bc1qouta', value: 350_001_234 }),
        makeVout({ scriptpubkey_address: 'bc1qoutb', value: 149_997_266 })
      ]
    })
    expect(signalVote(tx, 'unnecessary_input')).toBeUndefined()
  })

  it('does not double-vote an output already counted as shadow change', () => {
    const tx = makeTx({
      fee: 1500,
      vin: [
        makeVin({ prevout: wpkh('bc1qin1', 100_000_000) }),
        makeVin({ prevout: wpkh('bc1qin2', 100_000_000) })
      ],
      vout: [
        makeVout({ scriptpubkey_address: 'bc1qouta', value: 195_001_234 }),
        makeVout({ scriptpubkey_address: 'bc1qoutb', value: 4_997_266 })
      ]
    })
    expect(signalVote(tx, 'shadow_change')).toBe(1)
    expect(signalVote(tx, 'unnecessary_input')).toBeUndefined()
  })

  it('does not fire when an input prevout is missing', () => {
    const tx = makeTx({
      fee: 1500,
      vin: [
        makeVin({ prevout: wpkh('bc1qin1', 300_000_000) }),
        makeVin({ prevout: null })
      ],
      vout: [
        makeVout({ scriptpubkey_address: 'bc1qouta', value: 250_001_234 }),
        makeVout({ scriptpubkey_address: 'bc1qoutb', value: 49_997_266 })
      ]
    })
    expect(signalVote(tx, 'unnecessary_input')).toBeUndefined()
  })
})
