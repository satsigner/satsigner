import { sha256 } from '@noble/hashes/sha2'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils'

import type { TestPayloadPreset } from '@/types/models/TestPayload'

export const SAMPLE_BECH32_ADDRESS =
  'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'
export const SAMPLE_BOLT11_INVOICE =
  'lnbc2100n1pj9x7zpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdpl2pkx2ctnv5sxxmmwwd5kgetjypeh2ursdae8g6twvus8g6rfwvs8qun0dfjkxaq8rkx3yf5tcsyz3d73gafnh3cax9rn449d9p5uxz9ezhhypd0elx87sjle52x86fux2ypatgddc6k63n7erqz25le42c4u4ecky03ylcqca784w'

const HEX_CHARS = '0123456789abcdef'
const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const BASE64URL_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

function deterministicStream(
  seed: number,
  length: number,
  alphabet: string
): string {
  const chars: string[] = []
  const mod = alphabet.length
  const state = { value: Math.trunc(seed) }
  for (const _ of Array.from({ length })) {
    // xorshift32: deterministic, high-entropy (incompressible) stream for backup/stress tests
    state.value ^= state.value << 13
    state.value ^= state.value >>> 17
    state.value ^= state.value << 5
    chars.push(alphabet[Math.abs(state.value) % mod])
  }
  return chars.join('')
}

export function buildSyntheticCashuToken(
  bodyLength: number,
  seed: number
): string {
  // Cashu V4 (NUT-00) tokens start with "cashuB" followed by base64url-encoded CBOR proofs
  const prefix = 'cashuBo2F0gaJhaUg'
  const remaining = Math.max(0, bodyLength - prefix.length)
  return prefix + deterministicStream(seed, remaining, BASE64URL_CHARS)
}

export function buildSyntheticPsbt(
  bodyHexLength: number,
  seed: number
): string {
  // Real PSBT magic header ("psbt\xff" in hex = 70736274ff) + deterministic hex body
  const prefix = '70736274ff0100'
  const remaining = Math.max(0, bodyHexLength - prefix.length)
  return prefix + deterministicStream(seed, remaining, HEX_CHARS)
}

export function buildSyntheticBip329Labels(
  count: number,
  firstSeed: number,
  labelForRow: (rowNumber: number) => string
): string {
  return Array.from({ length: count }, (_, index) => {
    const txid = deterministicStream(firstSeed + index, 64, HEX_CHARS)
    return JSON.stringify({
      label: labelForRow(index + 1),
      ref: txid,
      spendable: index % 3 !== 0,
      type: index % 2 === 0 ? 'tx' : 'addr'
    })
  }).join('\n')
}

export function buildSyntheticEncryptedBackup(
  ciphertextLength: number,
  seed: number
): string {
  // Simulates Satsigner's AES-GCM encrypted backup envelope (high-entropy
  // ciphertext, realistic incompressible bytes for worst-case throughput tests).
  return JSON.stringify({
    ciphertext: deterministicStream(seed, ciphertextLength, BASE64_CHARS),
    iv: deterministicStream(seed + 1, 16, BASE64_CHARS),
    kdf: 'pbkdf2-sha256',
    salt: deterministicStream(seed + 2, 24, BASE64_CHARS),
    version: 2
  })
}

export function makeTestPayloadPreset<TId extends string, TKind extends string>(
  id: TId,
  label: string,
  description: string,
  kind: TKind,
  payload: string
): TestPayloadPreset<TId, TKind> {
  const bytes = utf8ToBytes(payload)
  return {
    description,
    id,
    kind,
    label,
    payload,
    rawByteLength: bytes.length,
    sha256Hex: bytesToHex(sha256(bytes))
  }
}

// Builds each preset once, on first use, and finds a preset by the SHA-256 of
// a received payload.
export function createTestPayloadPresetCatalog<
  TId extends string,
  TPreset extends { sha256Hex: string }
>(ids: readonly TId[], createPreset: (id: TId) => TPreset) {
  const cache = new Map<TId, TPreset>()

  function build(id: TId) {
    const cached = cache.get(id)
    if (cached) {
      return cached
    }
    const built = createPreset(id)
    cache.set(id, built)
    return built
  }

  function matchBySha256(sha256Hex: string | null) {
    if (!sha256Hex) {
      return null
    }
    return ids.find((id) => build(id).sha256Hex === sha256Hex) ?? null
  }

  return { build, matchBySha256 }
}
