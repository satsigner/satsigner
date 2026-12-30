import * as bitcoinjs from 'bitcoinjs-lib'

import { t } from '@/locales'
import type { Account } from '@/types/models/Account'
import type { SweepKeyScan, SweepUtxo } from '@/types/models/WifSweep'
import type { Server } from '@/types/settings/blockchain'
import { InvalidInputError } from '@/utils/errors'
import { decodeWif } from '@/utils/wif'
import {
  buildSignedSweepTransaction,
  buildWifSweepRequest,
  computeSweepEstimate,
  currentSweepScan,
  deriveSweepCandidateAddresses,
  isValidSweepFeeRate,
  sweepOutputVbytes,
  sweepOutputVbytesForScript
} from '@/utils/wifSweep'

// Not a BIP38 vector: the example key of the Bitcoin Wiki WIF page
// (https://en.bitcoin.it/wiki/Wallet_import_format), whose uncompressed WIF is
// 5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ. The compressed WIF and
// the addresses expected below come from the same key.
const PRIVATE_KEY_HEX =
  '0c28fca386c7a227600b2fe50b7cae11ec86d3bf1fbe471be89827e19d72aa1d'
const COMPRESSED_WIF = 'KwdMAjGmerYanjeui5SHS7JkmpZvVipYvB2LJGU1ZxJwYvP98617'
// Sweep destinations only need to be valid addresses of their network.
const DESTINATION_MAINNET = 'bc1qs5g58y64vzls986hnrz3atj6p2tcdqqgvu5g5c'
const DESTINATION_TESTNET = 'tb1q96p9wfdt5esw7vgdzyrvwh6u0ta6qzspsajes3'
const P2WPKH_OUTPUT_VBYTES = 31
const SERVER: Server = {
  backend: 'esplora',
  name: 'test',
  network: 'bitcoin',
  url: 'test://server'
}
const SWEEP_UTXO: SweepUtxo = {
  address: DESTINATION_MAINNET,
  outputScript: new Uint8Array(),
  scriptType: 'P2WPKH',
  txid: 'aa'.repeat(32),
  value: 10_000,
  vout: 0
}

function makeDestinationAccount(): Account {
  return {
    addresses: [],
    createdAt: new Date('2024-01-01'),
    id: 'destination',
    keyCount: 1,
    keys: [],
    keysRequired: 1,
    labels: {},
    name: 'Savings',
    network: 'bitcoin',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date('2024-01-01'),
      relays: [],
      syncStart: new Date('2024-01-01'),
      trustedMemberDevices: []
    },
    policyType: 'singlesig',
    summary: {
      balance: 0,
      numberOfAddresses: 0,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [],
    utxos: []
  }
}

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

describe('sweepOutputVbytes', () => {
  it.each([
    ['bitcoin', DESTINATION_MAINNET, P2WPKH_OUTPUT_VBYTES],
    ['testnet', DESTINATION_TESTNET, P2WPKH_OUTPUT_VBYTES],
    ['bitcoin', '1GAehh7TsJAHuUAeKZcXf5CnwuGuGgyX2S', 34],
    ['bitcoin', 'not-an-address', 43]
  ] as const)(
    'prices a %s output to %s at %d vbytes',
    (network, address, vbytes) => {
      expect(sweepOutputVbytes(address, network)).toBe(vbytes)
    }
  )
})

describe('sweepOutputVbytesForScript', () => {
  it.each([
    ['P2PKH', 34],
    ['P2SH-P2WPKH', 32],
    ['P2WPKH', P2WPKH_OUTPUT_VBYTES],
    ['P2TR', 43],
    ['P2WSH', 43]
  ] as const)('prices a %s destination at %d vbytes', (script, vbytes) => {
    expect(sweepOutputVbytesForScript(script)).toBe(vbytes)
  })

  it('prices an unknown destination script as the largest output', () => {
    expect(sweepOutputVbytesForScript(undefined)).toBe(43)
  })
})

describe('computeSweepEstimate', () => {
  it('returns empty when no UTXOs exist', () => {
    expect(
      computeSweepEstimate({
        compressed: true,
        feeRateSatPerVb: 5,
        outputVbytes: P2WPKH_OUTPUT_VBYTES,
        utxos: []
      })
    ).toStrictEqual({ ok: false, reason: 'empty', totalSats: 0 })
  })

  it('adds the output size to the inputs', () => {
    const result = computeSweepEstimate({
      compressed: true,
      feeRateSatPerVb: 1,
      outputVbytes: P2WPKH_OUTPUT_VBYTES,
      utxos: [{ scriptType: 'P2WPKH', value: 10_000 }]
    })
    // 10.5 base + 68 for the P2WPKH input + 31 for the P2WPKH output
    expect(result).toMatchObject({ ok: true, vbytes: 110 })
  })

  it.each([
    [true, 190],
    [false, 222]
  ])(
    'prices a P2PKH input by its public key (compressed: %s)',
    (compressed, vbytes) => {
      const result = computeSweepEstimate({
        compressed,
        feeRateSatPerVb: 1,
        outputVbytes: P2WPKH_OUTPUT_VBYTES,
        utxos: [{ scriptType: 'P2PKH', value: 10_000 }]
      })
      expect(result).toMatchObject({ ok: true, vbytes })
    }
  )

  it('prices the empty witness of each P2PKH input next to a witness input', () => {
    const result = computeSweepEstimate({
      compressed: true,
      feeRateSatPerVb: 1,
      outputVbytes: P2WPKH_OUTPUT_VBYTES,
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
      feeRateSatPerVb: 10,
      outputVbytes: P2WPKH_OUTPUT_VBYTES,
      utxos: [{ scriptType: 'P2PKH', value: 1000 }]
    })
    expect(result).toStrictEqual({
      ok: false,
      reason: 'belowDust',
      totalSats: 1000
    })
  })
})

describe('isValidSweepFeeRate', () => {
  it.each([
    [1, true],
    [2.5, true],
    [0.5, false],
    [Number.NaN, false],
    [Number.POSITIVE_INFINITY, false]
  ])('accepts %d sat/vB: %s', (feeRate, valid) => {
    expect(isValidSweepFeeRate(feeRate)).toBe(valid)
  })
})

describe('buildWifSweepRequest', () => {
  const draft: Parameters<typeof buildWifSweepRequest>[0] = {
    decoded: decodeWif(COMPRESSED_WIF, 'bitcoin'),
    destinationAccount: makeDestinationAccount(),
    feeRateSatPerVb: 5,
    network: 'bitcoin',
    server: SERVER,
    utxos: [SWEEP_UTXO]
  }

  it('builds the request from a decoded key', () => {
    expect(buildWifSweepRequest(draft)).toStrictEqual({
      compressed: true,
      destinationAccount: draft.destinationAccount,
      feeRateSatPerVb: 5,
      network: 'bitcoin',
      privateKeyHex: PRIVATE_KEY_HEX,
      server: SERVER,
      utxos: [SWEEP_UTXO]
    })
  })

  it.each([
    [
      'a key of another network',
      { decoded: decodeWif(COMPRESSED_WIF, 'signet') },
      'account.import.wif.networkMismatch'
    ],
    [
      'an invalid key',
      { decoded: decodeWif('nope', 'bitcoin') },
      'account.import.wif.invalid'
    ],
    [
      'no destination',
      { destinationAccount: undefined },
      'account.sweep.error.noDestination'
    ],
    [
      'a fee rate below the minimum',
      { feeRateSatPerVb: 0 },
      'account.sweep.error.invalidFeeRate'
    ],
    ['no coins', { utxos: [] }, 'account.sweep.error.empty']
  ] as const)('rejects %s', (_description, override, messageKey) => {
    const build = () => buildWifSweepRequest({ ...draft, ...override })
    expect(build).toThrow(InvalidInputError)
    expect(build).toThrow(t(messageKey))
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

describe('currentSweepScan', () => {
  const decoded = decodeWif(COMPRESSED_WIF, 'bitcoin')
  const scan: SweepKeyScan = {
    compressed: true,
    error: 'refused',
    privateKeyHex: PRIVATE_KEY_HEX,
    serverUrl: SERVER.url,
    utxos: []
  }

  it('keeps the scan of the entered key on the selected server', () => {
    expect(currentSweepScan(scan, decoded, SERVER.url)).toBe(scan)
  })

  it('drops the scan once another server is selected', () => {
    expect(currentSweepScan(scan, decoded, 'test://other')).toBeUndefined()
  })

  it('drops the scan of another key or compression', () => {
    expect(
      currentSweepScan(
        { ...scan, privateKeyHex: 'ff'.repeat(32) },
        decoded,
        SERVER.url
      )
    ).toBeUndefined()
    expect(
      currentSweepScan({ ...scan, compressed: false }, decoded, SERVER.url)
    ).toBeUndefined()
  })

  it('has no scan while the key is invalid or unchecked', () => {
    expect(
      currentSweepScan(scan, { ok: false, reason: 'invalid' }, SERVER.url)
    ).toBeUndefined()
    expect(currentSweepScan(undefined, decoded, SERVER.url)).toBeUndefined()
  })
})
