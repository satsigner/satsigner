import * as bitcoinjs from 'bitcoinjs-lib'

import {
  SWEEP_PREVIEW_ADDRESS_MAINNET,
  SWEEP_PREVIEW_ADDRESS_TESTNET
} from '@/constants/wifSweep'
import type { SweepUtxo } from '@/types/models/WifSweep'
import {
  buildSignedSweepTransaction,
  computeSweepEstimate,
  deriveSweepCandidateAddresses
} from '@/utils/wifSweep'

const PRIVATE_KEY_HEX =
  '0c28fca386c7a227600b2fe50b7cae11ec86d3bf1fbe471be89827e19d72aa1d'
const DESTINATION_MAINNET = 'bc1qs5g58y64vzls986hnrz3atj6p2tcdqqgvu5g5c'

function makeDummyPrevTx(outputScript: Uint8Array, value: number) {
  const tx = new bitcoinjs.Transaction()
  tx.version = 2
  tx.addInput(Buffer.alloc(32, 1), 0)
  tx.addOutput(outputScript, BigInt(value))
  return {
    rawTxHex: tx.toHex(),
    txid: tx.getId()
  }
}

describe('deriveSweepCandidateAddresses', () => {
  it('returns only P2PKH for an uncompressed private key', () => {
    const candidates = deriveSweepCandidateAddresses(
      PRIVATE_KEY_HEX,
      false,
      'bitcoin'
    )
    expect(candidates.map((c) => c.scriptType)).toStrictEqual(['P2PKH'])
    expect(candidates[0].address).toBe('1GAehh7TsJAHuUAeKZcXf5CnwuGuGgyX2S')
  })

  it('returns all four script types for a compressed private key', () => {
    const candidates = deriveSweepCandidateAddresses(
      PRIVATE_KEY_HEX,
      true,
      'bitcoin'
    )
    expect(candidates.map((c) => c.scriptType)).toStrictEqual([
      'P2PKH',
      'P2SH-P2WPKH',
      'P2WPKH',
      'P2TR'
    ])
    expect(candidates[0].address).toBe('1LoVGDgRs9hTfTNJNuXKSpywcbdvwRXpmK')
    expect(candidates[1].address.startsWith('3')).toBe(true)
    expect(candidates[2].address.startsWith('bc1q')).toBe(true)
    expect(candidates[3].address.startsWith('bc1p')).toBe(true)
  })
})

describe('computeSweepEstimate', () => {
  it('returns empty when no UTXOs exist', () => {
    expect(
      computeSweepEstimate({
        compressed: true,
        destinationAddress: DESTINATION_MAINNET,
        feeRateSatPerVb: 5,
        network: 'bitcoin',
        utxos: []
      })
    ).toStrictEqual({ ok: false, reason: 'empty', totalSats: 0 })
  })

  it.each([
    ['bitcoin', SWEEP_PREVIEW_ADDRESS_MAINNET],
    ['testnet', SWEEP_PREVIEW_ADDRESS_TESTNET],
    ['signet', SWEEP_PREVIEW_ADDRESS_TESTNET]
  ] as const)(
    'prices the %s preview address as a P2WPKH output',
    (network, address) => {
      const result = computeSweepEstimate({
        compressed: true,
        destinationAddress: address,
        feeRateSatPerVb: 1,
        network,
        utxos: [{ scriptType: 'P2WPKH', value: 10_000 }]
      })
      // 10.5 base + 68 for the P2WPKH input + 31 for the P2WPKH output
      expect(result).toMatchObject({ ok: true, vbytes: 110 })
    }
  )

  it.each([
    [true, 190],
    [false, 222]
  ])(
    'prices a P2PKH input by its public key (compressed: %s)',
    (compressed, vbytes) => {
      const result = computeSweepEstimate({
        compressed,
        destinationAddress: DESTINATION_MAINNET,
        feeRateSatPerVb: 1,
        network: 'bitcoin',
        utxos: [{ scriptType: 'P2PKH', value: 10_000 }]
      })
      expect(result).toMatchObject({ ok: true, vbytes })
    }
  )

  it('prices the empty witness of each P2PKH input next to a witness input', () => {
    const result = computeSweepEstimate({
      compressed: true,
      destinationAddress: DESTINATION_MAINNET,
      feeRateSatPerVb: 1,
      network: 'bitcoin',
      utxos: [
        { scriptType: 'P2PKH', value: 10_000 },
        { scriptType: 'P2PKH', value: 10_000 },
        { scriptType: 'P2PKH', value: 10_000 },
        { scriptType: 'P2PKH', value: 10_000 },
        { scriptType: 'P2WPKH', value: 10_000 }
      ]
    })
    // 10.5 base + 4 × (148 + 0.25) + 68 for the P2WPKH input + 31 output
    expect(result).toMatchObject({ ok: true, vbytes: 703 })
  })

  it('returns belowDust when balance cannot cover fee + dust', () => {
    const result = computeSweepEstimate({
      compressed: true,
      destinationAddress: DESTINATION_MAINNET,
      feeRateSatPerVb: 10,
      network: 'bitcoin',
      utxos: [{ scriptType: 'P2PKH', value: 1000 }]
    })
    expect(result).toStrictEqual({
      ok: false,
      reason: 'belowDust',
      totalSats: 1000
    })
  })
})

describe('buildSignedSweepTransaction', () => {
  it('signs and finalizes an uncompressed P2PKH sweep', () => {
    const [p2pkh] = deriveSweepCandidateAddresses(
      PRIVATE_KEY_HEX,
      false,
      'bitcoin'
    )
    const prev = makeDummyPrevTx(p2pkh.outputScript, 50_000)
    const utxo: SweepUtxo = {
      address: p2pkh.address,
      outputScript: p2pkh.outputScript,
      rawTxHex: prev.rawTxHex,
      scriptType: 'P2PKH',
      txid: prev.txid,
      value: 50_000,
      vout: 0
    }

    const signed = buildSignedSweepTransaction({
      compressed: false,
      destinationAddress: DESTINATION_MAINNET,
      feeRateSatPerVb: 5,
      network: 'bitcoin',
      privateKeyHex: PRIVATE_KEY_HEX,
      utxos: [utxo]
    })

    const tx = bitcoinjs.Transaction.fromHex(signed.txHex)
    expect(tx.getId()).toBe(signed.txid)
    expect(tx.ins).toHaveLength(1)
    expect(tx.outs).toHaveLength(1)
    expect(Number(tx.outs[0].value)).toBe(signed.receiveSats)
    expect(signed.receiveSats + signed.feeSats).toBe(50_000)
    expect(signed.feeSats / tx.virtualSize()).toBeGreaterThanOrEqual(5)
  })

  it.each([
    ['understates the value', { value: 40_000 }],
    ['points past the outputs', { vout: 1 }]
  ])('rejects a P2PKH input whose server data %s', (_description, override) => {
    const [p2pkh] = deriveSweepCandidateAddresses(
      PRIVATE_KEY_HEX,
      false,
      'bitcoin'
    )
    const prev = makeDummyPrevTx(p2pkh.outputScript, 50_000)
    const utxo: SweepUtxo = {
      address: p2pkh.address,
      outputScript: p2pkh.outputScript,
      rawTxHex: prev.rawTxHex,
      scriptType: 'P2PKH',
      txid: prev.txid,
      value: 50_000,
      vout: 0,
      ...override
    }

    expect(() =>
      buildSignedSweepTransaction({
        compressed: false,
        destinationAddress: DESTINATION_MAINNET,
        feeRateSatPerVb: 5,
        network: 'bitcoin',
        privateKeyHex: PRIVATE_KEY_HEX,
        utxos: [utxo]
      })
    ).toThrow('P2PKH input value does not match its previous transaction')
  })

  it('signs and finalizes a mixed sweep across P2PKH, P2SH-P2WPKH, P2WPKH, and P2TR', () => {
    const candidates = deriveSweepCandidateAddresses(
      PRIVATE_KEY_HEX,
      true,
      'bitcoin'
    )
    const utxos: SweepUtxo[] = candidates.map((candidate, idx) => {
      const value = 25_000 + idx * 1000
      const prev = makeDummyPrevTx(candidate.outputScript, value)
      return {
        address: candidate.address,
        outputScript: candidate.outputScript,
        rawTxHex: candidate.scriptType === 'P2PKH' ? prev.rawTxHex : undefined,
        redeemScript: candidate.redeemScript,
        scriptType: candidate.scriptType,
        txid: prev.txid,
        value,
        vout: 0
      }
    })

    const total = utxos.reduce((sum, u) => sum + u.value, 0)
    const signed = buildSignedSweepTransaction({
      compressed: true,
      destinationAddress: DESTINATION_MAINNET,
      feeRateSatPerVb: 5,
      network: 'bitcoin',
      privateKeyHex: PRIVATE_KEY_HEX,
      utxos
    })

    const tx = bitcoinjs.Transaction.fromHex(signed.txHex)
    expect(tx.getId()).toBe(signed.txid)
    expect(tx.ins).toHaveLength(4)
    expect(tx.outs).toHaveLength(1)
    expect(Number(tx.outs[0].value)).toBe(signed.receiveSats)
    expect(signed.receiveSats + signed.feeSats).toBe(total)
    expect(signed.feeSats / tx.virtualSize()).toBeGreaterThanOrEqual(5)
  })
})
