import ecc from '@bitcoinerlab/secp256k1'
import bs58check from 'bs58check'

import {
  COMPRESSED_PUBKEY_PREFIX_BYTES,
  PRIVATE_KEY_BYTE_LENGTH
} from '@/constants/btc'
import { t } from '@/locales'
import type { Bip38UnlockResult } from '@/types/bips/38'
import type { Account, Secret } from '@/types/models/Account'
import type { ScriptVersionType } from '@/types/models/Script'
import type {
  WifDecodeFailure,
  WifDecodeResult,
  WifDetectResult,
  WifScriptLimit
} from '@/types/models/Wif'
import type { Network } from '@/types/settings/blockchain'
import { decryptBip38 } from '@/utils/bip38'
import type { DetectedContent } from '@/utils/contentDetector'
import { addDescriptorChecksum } from '@/utils/descriptor'
import { InvalidInputError } from '@/utils/errors'

const PRIVATE_KEY_HEX_LENGTH = PRIVATE_KEY_BYTE_LENGTH * 2
const WIF_VERSION_MAINNET = 0x80
const WIF_VERSION_TESTNET = 0xef
const WIF_COMPRESSED_FLAG = 0x01
// A WIF is 51 (uncompressed) or 52 (compressed) Base58 characters. Longer
// text, such as a pasted PSBT, is turned away before the quadratic decode.
const WIF_MAX_ENCODED_LENGTH = 52
const COMPRESSED_PUBLIC_KEY_PREFIX_HEX_LENGTH =
  COMPRESSED_PUBKEY_PREFIX_BYTES * 2
const HEX_PATTERN = /^[0-9a-f]+$/i

const COMPRESSED_WIF_SCRIPT_VERSIONS = ['P2PKH', 'P2WPKH', 'P2TR'] as const
const UNCOMPRESSED_WIF_SCRIPT_VERSIONS = ['P2PKH'] as const

const SINGLE_SIG_SCRIPT_VERSIONS = [
  'P2PKH',
  'P2SH-P2WPKH',
  'P2WPKH',
  'P2TR'
] as const satisfies readonly ScriptVersionType[]

function decodeWifPayload(wif: string) {
  try {
    return Buffer.from(bs58check.decode(wif))
  } catch {
    return undefined
  }
}

function wifVersion(network: Network) {
  return network === 'bitcoin' ? WIF_VERSION_MAINNET : WIF_VERSION_TESTNET
}

function allowedScriptVersions(compressed: boolean) {
  return compressed
    ? COMPRESSED_WIF_SCRIPT_VERSIONS
    : UNCOMPRESSED_WIF_SCRIPT_VERSIONS
}

export function isScriptVersionAllowedForWif(
  scriptVersion: ScriptVersionType,
  compressed: boolean
) {
  return allowedScriptVersions(compressed).some(
    (allowed) => allowed === scriptVersion
  )
}

export function scriptVersionForWifImport(
  scriptVersion: ScriptVersionType,
  compressed: boolean
): ScriptVersionType {
  if (isScriptVersionAllowedForWif(scriptVersion, compressed)) {
    return scriptVersion
  }
  return 'P2PKH'
}

export function wifScriptLimits(compressed: boolean): WifScriptLimit[] {
  return SINGLE_SIG_SCRIPT_VERSIONS.filter(
    (script) => !isScriptVersionAllowedForWif(script, compressed)
  ).map((script) => ({
    reason: compressed ? 'unsupported' : 'uncompressed',
    script
  }))
}

export function detectWif(wif: string): WifDetectResult {
  const trimmed = wif.trim()
  if (!trimmed || trimmed.length > WIF_MAX_ENCODED_LENGTH) {
    return { ok: false }
  }

  const payload = decodeWifPayload(trimmed)
  if (!payload) {
    return { ok: false }
  }

  const compressed = payload.length === PRIVATE_KEY_BYTE_LENGTH + 2
  const uncompressed = payload.length === PRIVATE_KEY_BYTE_LENGTH + 1
  if (!compressed && !uncompressed) {
    return { ok: false }
  }
  if (compressed && payload.at(-1) !== WIF_COMPRESSED_FLAG) {
    return { ok: false }
  }

  const [versionByte] = payload
  if (
    versionByte !== WIF_VERSION_MAINNET &&
    versionByte !== WIF_VERSION_TESTNET
  ) {
    return { ok: false }
  }

  const privateKey = payload.subarray(1, 1 + PRIVATE_KEY_BYTE_LENGTH)
  if (!ecc.isPrivate(privateKey)) {
    return { ok: false }
  }

  return {
    compressed,
    isMainnet: versionByte === WIF_VERSION_MAINNET,
    ok: true,
    privateKeyHex: Buffer.from(privateKey).toString('hex')
  }
}

export function decodeWif(wif: string, network: Network): WifDecodeResult {
  const detected = detectWif(wif)
  if (!detected.ok) {
    return { ok: false, reason: 'invalid' }
  }
  const expectsMainnet = network === 'bitcoin'
  if (detected.isMainnet !== expectsMainnet) {
    return { ok: false, reason: 'network' }
  }
  return {
    compressed: detected.compressed,
    ok: true,
    privateKeyHex: detected.privateKeyHex
  }
}

function wifDecodeFailureText(reason: WifDecodeFailure) {
  if (reason === 'network') {
    return t('account.import.wif.networkMismatch')
  }
  return t('account.import.wif.invalid')
}

// A BIP38 key is not a WIF yet: it gets no error until it is unlocked.
export function wifInputError(
  text: string,
  decoded: WifDecodeResult,
  encrypted: boolean
) {
  if (!text.trim() || decoded.ok || encrypted) {
    return
  }
  return wifDecodeFailureText(decoded.reason)
}

export function requireDecodedWif(decoded: WifDecodeResult) {
  if (!decoded.ok) {
    throw new InvalidInputError(wifDecodeFailureText(decoded.reason))
  }
  return decoded
}

export function privateKeyFromScan(content: DetectedContent) {
  if (content.type !== 'bitcoin_wif' && content.type !== 'bitcoin_bip38') {
    throw new InvalidInputError(t('account.import.wif.invalid'))
  }
  return content.cleaned
}

export function isPrivateKeyHex(value: string) {
  return (
    value.length === PRIVATE_KEY_HEX_LENGTH &&
    HEX_PATTERN.test(value) &&
    ecc.isPrivate(Buffer.from(value, 'hex'))
  )
}

function publicKeyHex(privateKeyHex: string, compressed: boolean) {
  if (!isPrivateKeyHex(privateKeyHex)) {
    return
  }
  const privateKey = Buffer.from(privateKeyHex, 'hex')
  const point = ecc.pointFromScalar(privateKey, compressed)
  if (!point) {
    return
  }
  return Buffer.from(point).toString('hex')
}

export function publicDescriptorFromPrivateKey(
  privateKeyHex: string,
  compressed: boolean,
  scriptVersion: ScriptVersionType
) {
  if (!isScriptVersionAllowedForWif(scriptVersion, compressed)) {
    return
  }
  const publicKey = publicKeyHex(privateKeyHex, true)
  if (!publicKey) {
    return
  }

  if (scriptVersion === 'P2TR') {
    const xOnly = publicKey.slice(COMPRESSED_PUBLIC_KEY_PREFIX_HEX_LENGTH)
    return addDescriptorChecksum(`tr(${xOnly})`)
  }

  const keyHex = compressed ? publicKey : publicKeyHex(privateKeyHex, false)
  if (!keyHex) {
    return
  }

  if (scriptVersion === 'P2PKH') {
    return addDescriptorChecksum(`pkh(${keyHex})`)
  }

  return addDescriptorChecksum(`wpkh(${keyHex})`)
}

// BDK refuses a wallet whose receive and change descriptors are the same, and
// the SDK substitutes the receive descriptor when change is omitted. A WIF has
// one receive script, so change is a different script of the same key. The
// private form is what BDK extracts keys from; `wallet.sign` cannot sign a
// public-only descriptor.
export function walletDescriptorsFromPrivateKey(
  privateKeyHex: string,
  compressed: boolean,
  scriptVersion: ScriptVersionType,
  network: Network
) {
  if (!isScriptVersionAllowedForWif(scriptVersion, compressed)) {
    return
  }
  const wif = encodeWif(privateKeyHex, network, compressed)
  if (!wif) {
    return
  }
  const receive = privateDescriptorBody(scriptVersion, wif)
  const change = companionPrivateDescriptor(scriptVersion, compressed, wif)
  if (!receive || !change) {
    return
  }
  return {
    change: addDescriptorChecksum(change),
    receive: addDescriptorChecksum(receive)
  }
}

function privateDescriptorBody(scriptVersion: ScriptVersionType, wif: string) {
  if (scriptVersion === 'P2PKH') {
    return `pkh(${wif})`
  }
  if (scriptVersion === 'P2WPKH') {
    return `wpkh(${wif})`
  }
  if (scriptVersion === 'P2TR') {
    return `tr(${wif})`
  }
}

function companionPrivateDescriptor(
  scriptVersion: ScriptVersionType,
  compressed: boolean,
  wif: string
) {
  if (scriptVersion === 'P2PKH' && !compressed) {
    return `sh(pkh(${wif}))`
  }
  if (scriptVersion === 'P2PKH') {
    return `wpkh(${wif})`
  }
  return `pkh(${wif})`
}

export function wifImportSecret(
  decoded: Extract<WifDecodeResult, { ok: true }>,
  scriptVersion: ScriptVersionType
) {
  const externalDescriptor = publicDescriptorFromPrivateKey(
    decoded.privateKeyHex,
    decoded.compressed,
    scriptVersion
  )
  if (!externalDescriptor) {
    return
  }
  return {
    externalDescriptor,
    privateKey: decoded.privateKeyHex,
    privateKeyCompressed: decoded.compressed
  }
}

export function requireWifImportSecret(
  decoded: WifDecodeResult,
  scriptVersion: ScriptVersionType
) {
  const secret = wifImportSecret(requireDecodedWif(decoded), scriptVersion)
  if (!secret) {
    throw new InvalidInputError(t('account.import.wif.invalid'))
  }
  return secret
}

export function encodeWif(
  privateKeyHex: string,
  network: Network,
  compressed: boolean
) {
  if (!isPrivateKeyHex(privateKeyHex)) {
    return
  }
  const privateKey = Buffer.from(privateKeyHex, 'hex')
  const payload = compressed
    ? Buffer.concat([
        Buffer.from([wifVersion(network)]),
        privateKey,
        Buffer.from([WIF_COMPRESSED_FLAG])
      ])
    : Buffer.concat([Buffer.from([wifVersion(network)]), privateKey])
  return bs58check.encode(payload)
}

export async function unlockBip38Wif(
  encryptedKey: string,
  passphrase: string,
  network: Network
): Promise<Bip38UnlockResult> {
  const decrypted = await decryptBip38(encryptedKey, passphrase)
  if (!decrypted.ok) {
    return decrypted
  }
  const wif = encodeWif(decrypted.privateKeyHex, network, decrypted.compressed)
  if (!wif) {
    return { ok: false, reason: 'invalid' }
  }
  return { ...decrypted, wif }
}

export function isWifAccount(account: Pick<Account, 'keys'>) {
  return account.keys[0]?.creationType === 'importWif'
}

export function wifFromStoredSecret(secret: Secret, network: Network) {
  if (!secret.privateKey || secret.privateKeyCompressed === undefined) {
    return
  }
  return encodeWif(secret.privateKey, network, secret.privateKeyCompressed)
}
