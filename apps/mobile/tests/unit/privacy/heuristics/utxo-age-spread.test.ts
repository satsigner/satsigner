import type { AnalysisTx } from '@/utils/privacy/analysisTypes'
import { analyzeUtxoAgeSpread } from '@/utils/privacy/heuristics/utxo-age-spread'

function makeTx(overrides: Partial<AnalysisTx> = {}): AnalysisTx {
  return {
    fee: 1000,
    locktime: 0,
    size: 250,
    status: { block_height: 800000, confirmed: true },
    txid: 'abc123',
    version: 2,
    vin: [],
    vout: [],
    weight: 1000,
    ...overrides
  }
}

function makeVin(txid: string) {
  return {
    is_coinbase: false,
    prevout: {
      scriptpubkey: '',
      scriptpubkey_address: 'bc1q' + txid.slice(0, 38),
      scriptpubkey_asm: '',
      scriptpubkey_type: 'v0_p2wpkh',
      value: 100000
    },
    scriptsig: '',
    scriptsig_asm: '',
    sequence: 0xff_ff_ff_fe,
    txid,
    vout: 0
  }
}

describe('analyzeUtxoAgeSpread', () => {
  it('returns no findings for single-input transactions', () => {
    const tx = makeTx({ vin: [makeVin('aaa')] })
    const { findings } = analyzeUtxoAgeSpread(tx)
    expect(findings).toHaveLength(0)
  })

  it('returns no findings when parent txs are not available', () => {
    const tx = makeTx({ vin: [makeVin('aaa'), makeVin('bbb')] })
    const { findings } = analyzeUtxoAgeSpread(tx, undefined, {})
    expect(findings).toHaveLength(0)
  })

  it('returns no findings when spread is under 1 year', () => {
    const tx = makeTx({ vin: [makeVin('aaa'), makeVin('bbb')] })
    const parentTxs = new Map<string, AnalysisTx>()
    parentTxs.set(
      'aaa',
      makeTx({ status: { block_height: 790000, confirmed: true }, txid: 'aaa' })
    )
    parentTxs.set(
      'bbb',
      makeTx({ status: { block_height: 799000, confirmed: true }, txid: 'bbb' })
    )
    // Spread = 9000 blocks, well under 52560
    const { findings } = analyzeUtxoAgeSpread(tx, undefined, { parentTxs })
    expect(findings).toHaveLength(0)
  })

  it('flags LOW when spread exceeds 1 year', () => {
    const tx = makeTx({ vin: [makeVin('aaa'), makeVin('bbb')] })
    const parentTxs = new Map<string, AnalysisTx>()
    parentTxs.set(
      'aaa',
      makeTx({ status: { block_height: 700000, confirmed: true }, txid: 'aaa' })
    )
    parentTxs.set(
      'bbb',
      makeTx({ status: { block_height: 799000, confirmed: true }, txid: 'bbb' })
    )
    // Spread = 99000 blocks > 52560 (1 year)
    const { findings } = analyzeUtxoAgeSpread(tx, undefined, { parentTxs })
    expect(findings).toHaveLength(1)
    expect(findings[0]?.id).toBe('utxo-age-spread')
    expect(findings[0]?.severity).toBe('low')
    expect(findings[0]?.scoreImpact).toBe(-2)
  })

  it('flags MEDIUM when spread exceeds 4 years', () => {
    const tx = makeTx({ vin: [makeVin('aaa'), makeVin('bbb')] })
    const parentTxs = new Map<string, AnalysisTx>()
    parentTxs.set(
      'aaa',
      makeTx({ status: { block_height: 400000, confirmed: true }, txid: 'aaa' })
    )
    parentTxs.set(
      'bbb',
      makeTx({ status: { block_height: 799000, confirmed: true }, txid: 'bbb' })
    )
    // Spread = 399000 blocks > 210240 (4 years)
    const { findings } = analyzeUtxoAgeSpread(tx, undefined, { parentTxs })
    expect(findings).toHaveLength(1)
    expect(findings[0]?.severity).toBe('medium')
    expect(findings[0]?.scoreImpact).toBe(-4)
  })

  it('skips coinbase transactions', () => {
    const vin = makeVin('aaa')
    vin.is_coinbase = true
    const tx = makeTx({ vin: [vin, makeVin('bbb')] })
    const { findings } = analyzeUtxoAgeSpread(tx)
    expect(findings).toHaveLength(0)
  })

  it('skips unconfirmed transactions', () => {
    const tx = makeTx({
      status: { confirmed: false },
      vin: [makeVin('aaa'), makeVin('bbb')]
    })
    const { findings } = analyzeUtxoAgeSpread(tx)
    expect(findings).toHaveLength(0)
  })

  it('includes adversaryTiers and temporality', () => {
    const tx = makeTx({ vin: [makeVin('aaa'), makeVin('bbb')] })
    const parentTxs = new Map<string, AnalysisTx>()
    parentTxs.set(
      'aaa',
      makeTx({ status: { block_height: 400000, confirmed: true }, txid: 'aaa' })
    )
    parentTxs.set(
      'bbb',
      makeTx({ status: { block_height: 799000, confirmed: true }, txid: 'bbb' })
    )
    const { findings } = analyzeUtxoAgeSpread(tx, undefined, { parentTxs })
    expect(findings[0]?.adversaryTiers).toContain('passive_observer')
    expect(findings[0]?.temporality).toBe('historical')
  })
})
