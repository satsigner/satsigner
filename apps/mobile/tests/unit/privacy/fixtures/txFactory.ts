import type {
  MempoolTransaction,
  MempoolVin,
  MempoolVout,
  MempoolAddress,
  MempoolUtxo,
  MempoolOutspend
} from '@/lib/api/types'

let addrCounter = 0

/** Generate a unique bc1q address for test isolation. */
function uniqueAddr(): string {
  const hex = (addrCounter++).toString(16).padStart(38, '0')
  return `bc1q${hex}`
}

/** Reset the address counter between tests if needed. */
export function resetAddrCounter(): void {
  addrCounter = 0
}

export function makeVin(overrides: Partial<MempoolVin> = {}): MempoolVin {
  const addr = uniqueAddr()
  return {
    is_coinbase: false,
    prevout: {
      scriptpubkey: '0014' + 'c'.repeat(40),
      scriptpubkey_address: addr,
      scriptpubkey_asm: 'OP_0 OP_PUSHBYTES_20 ' + 'c'.repeat(40),
      scriptpubkey_type: 'v0_p2wpkh',
      value: 100000
    },
    scriptsig: '',
    scriptsig_asm: '',
    sequence: 0xff_ff_ff_fd,
    txid: 'b'.repeat(64),
    vout: 0,
    ...overrides
  }
}

export function makeVout(overrides: Partial<MempoolVout> = {}): MempoolVout {
  return {
    scriptpubkey: '0014' + 'd'.repeat(40),
    scriptpubkey_address: uniqueAddr(),
    scriptpubkey_asm: 'OP_0 OP_PUSHBYTES_20 ' + 'd'.repeat(40),
    scriptpubkey_type: 'v0_p2wpkh',
    value: 48_000,
    ...overrides
  }
}

export function makeTx(
  overrides: Partial<MempoolTransaction> = {}
): MempoolTransaction {
  return {
    fee: 1500,
    locktime: 0,
    size: 250,
    status: { block_height: 800000, block_time: 1700000000, confirmed: true },
    txid: 'a'.repeat(64),
    version: 2,
    vin: [makeVin()],
    vout: [makeVout(), makeVout({ value: 50_000 })],
    weight: 700,
    ...overrides
  }
}

export function makeAddress(
  overrides: Partial<MempoolAddress> = {}
): MempoolAddress {
  return {
    address: 'bc1q' + 'a'.repeat(38),
    chain_stats: {
      funded_txo_count: 1,
      funded_txo_sum: 100_000,
      spent_txo_count: 0,
      spent_txo_sum: 0,
      tx_count: 1
    },
    mempool_stats: {
      funded_txo_count: 0,
      funded_txo_sum: 0,
      spent_txo_count: 0,
      spent_txo_sum: 0,
      tx_count: 0
    },
    ...overrides
  }
}

export function makeUtxo(overrides: Partial<MempoolUtxo> = {}): MempoolUtxo {
  return {
    status: { block_height: 800000, confirmed: true },
    txid: 'a'.repeat(64),
    value: 50_000,
    vout: 0,
    ...overrides
  }
}

/** Create a coinbase vin (is_coinbase=true, prevout=null). */
export function makeCoinbaseVin(): MempoolVin {
  return {
    is_coinbase: true,
    prevout: null,
    scriptsig: '03e80700',
    scriptsig_asm: 'OP_PUSHBYTES_3 e80700',
    sequence: 0xff_ff_ff_ff,
    txid: '0'.repeat(64),
    vout: 0xff_ff_ff_ff
  }
}

/** Create an OP_RETURN output. */
export function makeOpReturnVout(data = 'deadbeef'): MempoolVout {
  return {
    scriptpubkey: `6a${data}`,
    scriptpubkey_asm: `OP_RETURN OP_PUSHBYTES_${data.length / 2} ${data}`,
    scriptpubkey_type: 'op_return',
    value: 0
  }
}

/** Create an outspend (default: unspent). */
export function makeOutspend(
  overrides: Partial<MempoolOutspend> = {}
): MempoolOutspend {
  return {
    spent: false,
    status: undefined,
    txid: undefined,
    vin: undefined,
    ...overrides
  }
}

/** Build a bare multisig script ASM string: OP_PUSHNUM_M <keys> OP_PUSHNUM_N OP_CHECKMULTISIG. */
export function makeMultisigAsm(m: number, keys: string[]): string {
  const keyParts = keys.map((k) => `OP_PUSHBYTES_33 ${k}`).join(' ')
  return `OP_PUSHNUM_${m} ${keyParts} OP_PUSHNUM_${keys.length} OP_CHECKMULTISIG`
}

/**
 * A transaction shaped like a WabiSabi coordinator's: P2WPKH inputs and
 * outputs sorted by value descending, one script per output, final
 * nSequence, nLockTime 0, nVersion 1.
 */
export function makeWabiSabiRound(
  inputValues: number[],
  outputValues: number[]
): MempoolTransaction {
  const desc = (v: number[]) => [...v].toSorted((a, b) => b - a)
  return makeTx({
    locktime: 0,
    version: 1,
    vin: desc(inputValues).map((value, i) =>
      makeVin({
        prevout: {
          scriptpubkey: '0014' + i.toString(16).padStart(40, 'e'),
          scriptpubkey_asm: '',
          scriptpubkey_type: 'v0_p2wpkh',
          scriptpubkey_address: uniqueAddr(),
          value
        },
        sequence: 0xffffffff,
        txid: i.toString(16).padStart(64, 'e')
      })
    ),
    vout: desc(outputValues).map((value, i) =>
      makeVout({
        scriptpubkey: '0014' + i.toString(16).padStart(40, 'f'),
        value
      })
    )
  })
}
