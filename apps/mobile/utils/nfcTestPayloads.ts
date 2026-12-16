import { sha256 } from '@noble/hashes/sha2'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils'

import type {
  NfcPayloadKind,
  NfcTestPreset,
  NfcTestPresetId
} from '@/types/models/Nfc'

const SAMPLE_BECH32_ADDRESS = 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'
const SAMPLE_BIP21_URI =
  'bitcoin:bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh?amount=0.00210000&label=Satsigner%20NFC%20Test'
const SAMPLE_BOLT11_INVOICE =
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

function buildSyntheticCashuToken(bodyLength: number, seed: number): string {
  // Cashu V4 (NUT-00) tokens start with "cashuB" followed by base64url-encoded CBOR proofs
  const prefix = 'cashuBo2F0gaJhaUg'
  const remaining = Math.max(0, bodyLength - prefix.length)
  return prefix + deterministicStream(seed, remaining, BASE64URL_CHARS)
}

function buildSyntheticPsbt(bodyHexLength: number, seed: number): string {
  // Real PSBT magic header ("psbt\xff" in hex = 70736274ff) + deterministic hex body
  const prefix = '70736274ff0100'
  const remaining = Math.max(0, bodyHexLength - prefix.length)
  return prefix + deterministicStream(seed, remaining, HEX_CHARS)
}

function buildSyntheticBip329Labels(count: number): string {
  return Array.from({ length: count }, (_, index) => {
    const txid = deterministicStream(1000 + index, 64, HEX_CHARS)
    return JSON.stringify({
      label: `NFC test payment #${index + 1} — coffee & channel rebalance`,
      ref: txid,
      spendable: index % 3 !== 0,
      type: index % 2 === 0 ? 'tx' : 'addr'
    })
  }).join('\n')
}

function buildSyntheticEncryptedBackup(
  ciphertextLength: number,
  seed: number
): string {
  // Simulates Satsigner's AES-GCM encrypted backup envelope (high-entropy ciphertext,
  // realistic incompressible bytes for worst-case NFC throughput testing).
  return JSON.stringify({
    ciphertext: deterministicStream(seed, ciphertextLength, BASE64_CHARS),
    iv: deterministicStream(seed + 1, 16, BASE64_CHARS),
    kdf: 'pbkdf2-sha256',
    salt: deterministicStream(seed + 2, 24, BASE64_CHARS),
    version: 2
  })
}

function makePreset(
  id: NfcTestPresetId,
  label: string,
  description: string,
  kind: NfcPayloadKind,
  payload: string
): NfcTestPreset {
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

export const NFC_TEST_PRESET_IDS: NfcTestPresetId[] = [
  'address',
  'bip21',
  'bolt11',
  'cashuSmall',
  'cashuLarge',
  'psbtSmall',
  'psbtLarge',
  'labels500',
  'backupMedium',
  'backupLarge',
  'stress1mb'
]

const presetCache = new Map<NfcTestPresetId, NfcTestPreset>()

export function buildNfcTestPreset(id: NfcTestPresetId): NfcTestPreset {
  const cached = presetCache.get(id)
  if (cached) {
    return cached
  }
  const built = createNfcTestPreset(id)
  presetCache.set(id, built)
  return built
}

function createNfcTestPreset(id: NfcTestPresetId): NfcTestPreset {
  switch (id) {
    case 'address': {
      return makePreset(
        'address',
        'Bitcoin Address (~42 B)',
        'Single Bech32 mainnet address',
        'address',
        SAMPLE_BECH32_ADDRESS
      )
    }
    case 'bip21': {
      return makePreset(
        'bip21',
        'BIP-21 Payment URI (~100 B)',
        'Address with amount and label',
        'address',
        SAMPLE_BIP21_URI
      )
    }
    case 'bolt11': {
      return makePreset(
        'bolt11',
        'Lightning Invoice (~260 B)',
        'BOLT11 payment request',
        'invoice',
        SAMPLE_BOLT11_INVOICE
      )
    }
    case 'cashuSmall': {
      return makePreset(
        'cashuSmall',
        'Cashu Token — Single Proof (~320 B)',
        'Typical Cashu V4 ecash token (cashuB...)',
        'cashu',
        buildSyntheticCashuToken(320, 0x0a_1b_2c_3d)
      )
    }
    case 'cashuLarge': {
      return makePreset(
        'cashuLarge',
        'Cashu Token — 64 Proofs (~12 KB)',
        'Large multi-proof Cashu V4 ecash bundle',
        'cashu',
        buildSyntheticCashuToken(12_288, 0x0b_2c_3d_4e)
      )
    }
    case 'psbtSmall': {
      return makePreset(
        'psbtSmall',
        'Small PSBT (~1.5 KB)',
        'Typical 1-input 2-output single-sig PSBT hex',
        'psbt',
        buildSyntheticPsbt(1536, 0x11_a2_b3_c4)
      )
    }
    case 'psbtLarge': {
      return makePreset(
        'psbtLarge',
        'Large Multisig PSBT (~16 KB)',
        'Multi-input 2-of-3 multisig PSBT hex',
        'psbt',
        buildSyntheticPsbt(16_384, 0x22_b3_c4_d5)
      )
    }
    case 'labels500': {
      return makePreset(
        'labels500',
        'BIP-329 Labels (500 rows, ~75 KB)',
        'Highly compressible JSONL wallet labels',
        'labels',
        buildSyntheticBip329Labels(500)
      )
    }
    case 'backupMedium': {
      return makePreset(
        'backupMedium',
        'Encrypted Backup — Medium (~128 KB)',
        'Incompressible AES-GCM encrypted wallet backup',
        'backup',
        buildSyntheticEncryptedBackup(131_000, 0x33_c4_d5_e6)
      )
    }
    case 'backupLarge': {
      return makePreset(
        'backupLarge',
        'Encrypted Backup — Large (~512 KB)',
        'Large multi-account encrypted backup',
        'backup',
        buildSyntheticEncryptedBackup(524_200, 0x44_d5_e6_f7)
      )
    }
    case 'stress1mb': {
      return makePreset(
        'stress1mb',
        'Stress Test — 1 MB (~1.0 MB)',
        'Maximum practical sustained NFC transfer test',
        'backup',
        buildSyntheticEncryptedBackup(1_048_450, 0x55_e6_f7_08)
      )
    }
    default: {
      return makePreset(
        'address',
        'Bitcoin Address (~42 B)',
        'Single Bech32 mainnet address',
        'address',
        SAMPLE_BECH32_ADDRESS
      )
    }
  }
}

export function matchPresetBySha256(
  sha256Hex: string | null
): NfcTestPresetId | null {
  if (!sha256Hex) {
    return null
  }
  for (const id of NFC_TEST_PRESET_IDS) {
    if (buildNfcTestPreset(id).sha256Hex === sha256Hex) {
      return id
    }
  }
  return null
}
