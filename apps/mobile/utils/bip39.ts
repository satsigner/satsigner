// BIP39 mnemonic code for generating deterministic keys:
// https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki
import { hmac } from '@noble/hashes/hmac'
import { pbkdf2Async } from '@noble/hashes/pbkdf2'
import { sha512 } from '@noble/hashes/sha512'
import { hex } from '@scure/base'
import { HDKey } from '@scure/bip32'
import { Language, Mnemonic, Network } from 'react-native-bdk-sdk'
import type { KeychainKind } from 'react-native-bdk-sdk'

import {
  BIP44_PURPOSE,
  BIP49_PURPOSE,
  BIP84_PURPOSE,
  BIP86_PURPOSE
} from '@/constants/derivation'
import type { MnemonicWordCount, WordListName } from '@/types/bips/39'
import {
  BIP39_ENTROPY_STEP_BITS,
  BIP39_MAX_ENTROPY_BITS,
  BIP39_MIN_ENTROPY_BITS,
  DEFAULT_WORD_LIST,
  LANGUAGE_MAP,
  WORD_COUNT_MAP,
  WORD_COUNT_TO_ENTROPY_BYTES,
  WORDLISTS
} from '@/types/bips/39'
import type { Secret } from '@/types/models/Account'
import type { ScriptVersionType } from '@/types/models/Script'
import {
  fingerprintToHex,
  getExtendedPublicKeyFromSeed,
  getFingerprintFromSeed,
  getPrivateDescriptorFromSeed,
  getPrivateDescriptorFromSeedWithPath,
  getPublicDescriptorFromSeed,
  getPublicDescriptorFromSeedWithPath,
  getVersionsForNetwork,
  getXpubForScriptVersion
} from '@/utils/bip32'

export function getWordList(name: WordListName = DEFAULT_WORD_LIST) {
  return WORDLISTS[name]
}

export function validateMnemonic(
  mnemonic: string,
  wordListName: WordListName = DEFAULT_WORD_LIST
) {
  const language = LANGUAGE_MAP[wordListName]
  if (!language && language !== 0) {
    return false
  }
  try {
    Mnemonic.fromStringIn(mnemonic, language)
    return true
  } catch {
    return false
  }
}

// From ElectrumMnemonicCode.java: prefixLength = parseInt(hex[0]) + 2
// Valid prefixes: "01" (standard), "100" (segwit), "101" (2fa-standard)
const ELECTRUM_SEED_VERSIONS: Record<string, string> = {
  '01': 'standard',
  '100': 'segwit',
  '101': '2fa-standard'
}

const enc = new TextEncoder()

export function detectElectrumSeed(mnemonic: string): string | null {
  const normalized = mnemonic
    .normalize('NFKD')
    .toLowerCase()
    .trim()
    .replaceAll(/\s+/g, ' ')
  try {
    const result = hmac(
      sha512,
      enc.encode('Seed version'),
      enc.encode(normalized)
    )
    const hmacHex = Buffer.from(result).toString('hex')
    const firstDigit = Number.parseInt(hmacHex[0], 16)
    if (Number.isNaN(firstDigit)) {
      return null
    }
    const prefixLength = firstDigit + 2
    const prefixSlice = hmacHex.slice(0, prefixLength).toLowerCase()
    return ELECTRUM_SEED_VERSIONS[prefixSlice] ?? null
  } catch {
    return null
  }
}

// Electrum seed derivation: PBKDF2(HMAC-SHA512, pass=NFKD(mnemonic), salt="electrum"+NFKD(passphrase), rounds=2048)
export function mnemonicToSeedElectrum(
  mnemonic: string,
  passphrase = ''
): Promise<Uint8Array> {
  const normalizedMnemonic = mnemonic
    .normalize('NFKD')
    .toLowerCase()
    .trim()
    .replaceAll(/\s+/g, ' ')
  const salt = `electrum${passphrase}`.normalize('NFKD')
  return pbkdf2Async(sha512, enc.encode(normalizedMnemonic), enc.encode(salt), {
    c: 2048,
    dkLen: 64
  })
}

// Electrum derivation paths by seed type (from Sparrow's Electrum.java)
export function getElectrumDerivationPath(seedType: string): string {
  return seedType === 'segwit' ? "m/0'" : 'm'
}

// Matches m, m/0', m/0h — the only paths used by Electrum seeds
export function isElectrumDerivationPath(path: string): boolean {
  return /^m(\/0[h'])?$/.test(path)
}

// scriptVersion for Electrum seed type: segwit → P2WPKH, standard → P2PKH
const ELECTRUM_SCRIPT_VERSION: Record<string, ScriptVersionType> = {
  '2fa-standard': 'P2PKH',
  segwit: 'P2WPKH',
  standard: 'P2PKH'
}

export async function getPrivateDescriptorFromElectrumMnemonic(
  mnemonic: string,
  electrumType: string,
  kind: KeychainKind,
  passphrase: string,
  network: Network
): Promise<string> {
  const seed = await mnemonicToSeedElectrum(mnemonic, passphrase)
  const scriptVersion = ELECTRUM_SCRIPT_VERSION[electrumType] ?? 'P2WPKH'
  // Strip leading "m/" — descriptor path format is just "0'" not "m/0'"
  const path = getElectrumDerivationPath(electrumType).replace(/^m\/?/, '')
  return getPrivateDescriptorFromSeedWithPath(
    seed,
    scriptVersion,
    kind,
    network,
    path
  )
}

async function getPublicDescriptorFromElectrumMnemonic(
  mnemonic: string,
  electrumType: string,
  kind: KeychainKind,
  passphrase: string,
  network: Network
): Promise<string> {
  const seed = await mnemonicToSeedElectrum(mnemonic, passphrase)
  const scriptVersion = ELECTRUM_SCRIPT_VERSION[electrumType] ?? 'P2WPKH'
  const path = getElectrumDerivationPath(electrumType).replace(/^m\/?/, '')
  return getPublicDescriptorFromSeedWithPath(
    seed,
    scriptVersion,
    kind,
    network,
    path
  )
}

/**
 * Generate a new BIP39 mnemonic.
 *
 * English uses BDK's native `Mnemonic` constructor (Rust OsRng / getrandom in
 * the shipped libbdk_ffi). Other wordlists draw entropy via
 * `crypto.getRandomValues` (react-native-get-random-values) and pass it to
 * `Mnemonic.fromEntropyIn`. Both are OS CSPRNG-backed; do not replace either
 * with Math.random or a non-crypto PRNG.
 */
export function generateMnemonic(
  wordCount: MnemonicWordCount = 12,
  wordListName: WordListName = DEFAULT_WORD_LIST
) {
  if (wordListName === 'english') {
    return new Mnemonic(WORD_COUNT_MAP[wordCount]).toString()
  }
  const language = LANGUAGE_MAP[wordListName]
  const entropySize = WORD_COUNT_TO_ENTROPY_BYTES[wordCount]
  const entropy = new Uint8Array(entropySize)
  crypto.getRandomValues(entropy)
  return Mnemonic.fromEntropyIn(entropy.buffer, language).toString()
}

function binaryStringToBytes(binary: string): number[] {
  const bytes: number[] = []
  for (let i = 0; i < binary.length; i += 8) {
    bytes.push(Number.parseInt(binary.slice(i, i + 8), 2))
  }
  return bytes
}

export function generateMnemonicFromEntropy(
  entropy: string,
  wordListName: WordListName = DEFAULT_WORD_LIST
) {
  if (
    entropy.length < BIP39_MIN_ENTROPY_BITS ||
    entropy.length > BIP39_MAX_ENTROPY_BITS
  ) {
    throw new Error(
      `Invalid Entropy: it must be range of [${BIP39_MIN_ENTROPY_BITS}, ${BIP39_MAX_ENTROPY_BITS}]`
    )
  }
  if (entropy.length % BIP39_ENTROPY_STEP_BITS !== 0) {
    throw new Error(
      `Invalid Entropy: it must be divisible by ${BIP39_ENTROPY_STEP_BITS}`
    )
  }
  const language = LANGUAGE_MAP[wordListName] ?? Language.English
  const bytes = binaryStringToBytes(entropy)
  return Mnemonic.fromEntropyIn(
    new Uint8Array(bytes).buffer,
    language
  ).toString()
}

export function mnemonicToSeed(mnemonic: string, passphrase = ''): Uint8Array {
  const m = Mnemonic.fromString(mnemonic)
  const seedHex = m.toSeedHex(passphrase)
  return new Uint8Array(Buffer.from(seedHex, 'hex'))
}

export async function getPublicDescriptorFromMnemonic(
  mnemonic: string,
  scriptVersion: ScriptVersionType,
  kind: KeychainKind,
  passphrase: string | undefined,
  network: Network
): Promise<string> {
  const electrumType = detectElectrumSeed(mnemonic)
  if (electrumType) {
    return await getPublicDescriptorFromElectrumMnemonic(
      mnemonic,
      electrumType,
      kind,
      passphrase ?? '',
      network
    )
  }
  const seed = mnemonicToSeed(mnemonic, passphrase ?? '')
  return getPublicDescriptorFromSeed(seed, scriptVersion, kind, network)
}

export function getPrivateDescriptorFromMnemonic(
  mnemonic: string,
  scriptVersion: ScriptVersionType,
  kind: KeychainKind,
  passphrase: string | undefined,
  network: Network
): string {
  const seed = mnemonicToSeed(mnemonic, passphrase ?? '')
  return getPrivateDescriptorFromSeed(seed, scriptVersion, kind, network)
}

export function getFingerprintFromMnemonic(
  mnemonic: string,
  passphrase: Secret['passphrase'] = undefined
) {
  const seed = mnemonicToSeed(mnemonic, passphrase ?? '')
  return getFingerprintFromSeed(seed)
}

function getFingerprintAndWipeSeed(seed: Uint8Array) {
  try {
    return getFingerprintFromSeed(seed)
  } finally {
    seed.fill(0)
  }
}

export async function getFingerprintFromElectrumMnemonic(
  mnemonic: string,
  passphrase = ''
) {
  try {
    const seed = await mnemonicToSeedElectrum(mnemonic, passphrase)
    return getFingerprintAndWipeSeed(seed)
  } catch {
    return null
  }
}

export function getExtendedPublicKeyFromMnemonic(
  mnemonic: string,
  passphrase: string,
  network: Network,
  scriptVersion: ScriptVersionType
) {
  const seed = mnemonicToSeed(mnemonic, passphrase)
  return getExtendedPublicKeyFromSeed(seed, network, scriptVersion)
}
/** Parse BIP32 path like "m/48'/0'/0'/2'" -> array of indexes (with hardened offset) */
function parsePath(path: string): number[] {
  if (!path || path === 'm') {
    return []
  }

  const parts = path.split('/')
  if (parts[0] !== 'm') {
    throw new Error('Derivation path must start with "m"')
  }

  const HARDENED_OFFSET = 0x80_00_00_00 // replace HDKey.HARDENED_OFFSET

  const items = parts.slice(1).map((p: string) => {
    const hardened = /('|h|H)$/.test(p)
    const index = Number.parseInt(p.replace(/['hH]/, ''), 10)
    if (Number.isNaN(index)) {
      throw new TypeError(`Invalid path segment: ${p}`)
    }
    return hardened ? index + HARDENED_OFFSET : index
  })

  return items
}
interface DeriveOptions {
  network?: 'mainnet' | 'testnet'
  path?: string
}

interface DerivationStep {
  depth: number
  index: number
  parentFingerprint: string
  fingerprint: string
  publicExtendedKey: string
}

function deriveXpubFromMnemonic(
  mnemonic: string,
  passphrase: string,
  opts: DeriveOptions = {}
) {
  const network: 'mainnet' | 'testnet' =
    opts.network === 'testnet' ? 'testnet' : 'mainnet'

  // default BIP48 P2WSH path
  const coinType = network === 'mainnet' ? 0 : 1
  const defaultPath = `m/48'/${coinType}'/0'/2'`
  const path = opts.path || defaultPath

  const seed = mnemonicToSeed(mnemonic, passphrase)

  // 2) master HDKey
  const versions = getVersionsForNetwork(network)
  const master = HDKey.fromMasterSeed(seed, versions)

  // ensure publicKey is not null
  const masterPubkeyHex = hex.encode(master.publicKey || new Uint8Array())
  const masterFingerprintHex = fingerprintToHex(master.fingerprint)

  // 3) derive path
  const indices = parsePath(path)
  let node = master
  const steps: DerivationStep[] = []

  let parentFingerprint = 0

  for (const [i, index] of indices.entries()) {
    node = node.deriveChild(index)

    if (i === 2) {
      parentFingerprint = node.fingerprint
    }

    steps.push({
      depth: node.depth,
      fingerprint: fingerprintToHex(node.fingerprint),
      index,
      parentFingerprint: fingerprintToHex(node.parentFingerprint || 0),
      publicExtendedKey: node.publicExtendedKey
    })
  }

  const accountXpub = node.publicExtendedKey

  return {
    masterFingerprint: masterFingerprintHex,
    masterPubkeyHex,
    network,
    parentFingerprint: fingerprintToHex(parentFingerprint),
    path,
    steps,
    xpub: accountXpub
  }
}

function getExtendedPublicKeyFromMnemonicCustom(
  mnemonic: NonNullable<Secret['mnemonic']>,
  passphrase: string,
  network: Network,
  scriptVersion?: ScriptVersionType,
  path?: string,
  isMultisig = false
) {
  const networkString = network === Network.Bitcoin ? 'mainnet' : 'testnet'

  if (
    scriptVersion &&
    isMultisig &&
    [
      'P2SH',
      'P2SH-P2WSH',
      'P2WSH',
      'P2WPKH',
      'P2PKH',
      'P2SH-P2WPKH',
      'P2TR'
    ].includes(scriptVersion)
  ) {
    return getXpubForScriptVersion(
      mnemonic,
      passphrase,
      scriptVersion,
      networkString
    )
  }

  let derivationPath = path
  if (!path && !isMultisig) {
    const coinType = networkString === 'mainnet' ? '0' : '1'
    switch (scriptVersion) {
      case 'P2PKH': {
        derivationPath = `m/${BIP44_PURPOSE}'/${coinType}'/0'` // BIP44
        break
      }
      case 'P2SH-P2WPKH': {
        derivationPath = `m/${BIP49_PURPOSE}'/${coinType}'/0'` // BIP49
        break
      }
      case 'P2WPKH': {
        derivationPath = `m/${BIP84_PURPOSE}'/${coinType}'/0'` // BIP84
        break
      }
      case 'P2TR': {
        derivationPath = `m/${BIP86_PURPOSE}'/${coinType}'/0'` // BIP86
        break
      }
      // P2WSH, P2SH-P2WSH, P2SH are typically multisig only
      default: {
        break
      }
    }
  }

  const result = deriveXpubFromMnemonic(mnemonic, passphrase, {
    network: networkString,
    path: derivationPath
  })

  return result.xpub
}

export { getExtendedPublicKeyFromMnemonicCustom }
