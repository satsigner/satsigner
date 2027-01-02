/**
 * Multisig detection from an input's witness/script data.
 *
 * Copied from am-i-exposed (MIT) — see LICENSE.am-i-exposed.
 */
import type { AnalysisInput } from './analysisTypes'
import { hexToBytes } from './hex'

export type MultisigInfo = {
  m: number
  n: number
  scriptType: 'p2sh' | 'p2wsh' | 'p2sh-p2wsh'
}

type MultisigThreshold = { m: number; n: number }

/**
 * Parse multisig M-of-N from a transaction input's witness/script data.
 * Returns null if the input is not spending a multisig script.
 *
 * Detection methods (in priority order):
 * 1. Parse inner_witnessscript_asm (most reliable, from mempool.space API)
 * 2. Parse last witness stack element as raw hex (fallback)
 * 3. Parse inner_redeemscript_asm for legacy P2SH multisig
 */
export function parseMultisigFromInput(
  vin: AnalysisInput
): MultisigInfo | null {
  const nestedWitness = parseFromAsm(vin.inner_witnessscript_asm)
  if (nestedWitness) {
    return {
      ...nestedWitness,
      scriptType: vin.inner_redeemscript_asm ? 'p2sh-p2wsh' : 'p2wsh'
    }
  }

  const { witness } = vin
  const lastWitness = witness?.at(-1)
  const isMultisigWitness =
    witness !== undefined &&
    witness.length >= MIN_MULTISIG_WITNESS &&
    lastWitness !== undefined &&
    lastWitness !== ''
  if (isMultisigWitness) {
    const fromHex = parseMultisigFromHex(lastWitness)
    if (fromHex) {
      return {
        ...fromHex,
        scriptType: vin.inner_redeemscript_asm ? 'p2sh-p2wsh' : 'p2wsh'
      }
    }
  }

  const legacy = parseFromAsm(vin.inner_redeemscript_asm)
  if (legacy) {
    return { ...legacy, scriptType: 'p2sh' }
  }

  return null
}

const MIN_MULTISIG_WITNESS = 4

const MULTISIG_ASM_RE =
  /^OP_PUSHNUM_(\d+)\s+(?:OP_PUSHBYTES_(?:33|65)\s+[0-9a-f]+\s*)+OP_PUSHNUM_(\d+)\s+OP_CHECKMULTISIG$/

const MIN_MULTISIG_DEPTH = 1
const MAX_MULTISIG_DEPTH = 16
const OP_1 = 0x51
const OP_16 = 0x60
const OP_CHECKMULTISIG = 0xae
const COMPRESSED_PUBKEY_LENGTH = 33
const UNCOMPRESSED_PUBKEY_LENGTH = 65
const MIN_MULTISIG_SCRIPT_HEX_LENGTH = 10

function parseFromAsm(asm: string | undefined): MultisigThreshold | null {
  if (!asm) {
    return null
  }

  const [, mStr, nStr] = asm.match(MULTISIG_ASM_RE) ?? []
  if (mStr === undefined || nStr === undefined) {
    return null
  }

  const m = Number.parseInt(mStr, 10)
  const n = Number.parseInt(nStr, 10)
  const isOutOfRange =
    m < MIN_MULTISIG_DEPTH ||
    m > MAX_MULTISIG_DEPTH ||
    n < MIN_MULTISIG_DEPTH ||
    n > MAX_MULTISIG_DEPTH ||
    m > n
  if (isOutOfRange) {
    return null
  }

  return { m, n }
}

/**
 * Parse multisig from raw hex-encoded script.
 * Format: OP_M <pubkey1> <pubkey2> ... OP_N OP_CHECKMULTISIG
 * OP_1..OP_16 = 0x51..0x60, OP_CHECKMULTISIG = 0xae
 */
function parseMultisigFromHex(hex: string): MultisigThreshold | null {
  if (hex.length < MIN_MULTISIG_SCRIPT_HEX_LENGTH) {
    return null
  }

  const bytes = hexToBytes(hex)
  if (bytes.at(-1) !== OP_CHECKMULTISIG) {
    return null
  }

  const [mByte] = bytes
  const [nByte] = bytes.slice(-2)
  if (mByte === undefined || nByte === undefined) {
    return null
  }

  const isOpN = (byte: number) => byte >= OP_1 && byte <= OP_16
  if (!isOpN(mByte) || !isOpN(nByte)) {
    return null
  }

  const m = mByte - (OP_1 - 1)
  const n = nByte - (OP_1 - 1)
  if (m > n) {
    return null
  }

  const pubkeyCount = countPubkeys(bytes)
  return pubkeyCount === n ? { m, n } : null
}

/** Pubkeys between the OP_M and OP_N bytes; -1 when the script is malformed. */
function countPubkeys(bytes: Uint8Array): number {
  const opNIndex = bytes.length - 2
  let count = 0
  let pos = 1

  while (pos < opNIndex) {
    const keyLength = bytes[pos]
    const isValidLength =
      keyLength === COMPRESSED_PUBKEY_LENGTH ||
      keyLength === UNCOMPRESSED_PUBKEY_LENGTH
    if (keyLength === undefined || !isValidLength) {
      return -1
    }
    pos += keyLength + 1
    count += 1
  }

  return pos === opNIndex ? count : -1
}
