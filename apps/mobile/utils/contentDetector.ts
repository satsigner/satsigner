import ecc from '@bitcoinerlab/secp256k1'
import * as bitcoinjs from 'bitcoinjs-lib'
import * as nostrKinds from 'nostr-tools/kinds'

import { NOSTR_BECH32_ID_MIN_LENGTH } from '@/constants/nostr'
import { isBBQRFragment } from '@/utils/bbqr'
import { isBip38 } from '@/utils/bip38'
import {
  isBitcoinUri,
  isLightningAddress,
  validateArkAddressWithNetwork,
  validateBolt12,
  validateLightning
} from '@/utils/bip321'
import { isPSBT } from '@/utils/bitcoinContent'
import {
  parseImportedDescriptorPayload,
  parseXpubInput
} from '@/utils/descriptor'
import { readEcashToken } from '@/utils/ecashToken'
import { formatParsedLndPeer, parseLndPeerUri } from '@/utils/lndOpenChannel'
import { parseLndConnectionInput } from '@/utils/lndRestRemoteConfig'
import { isLNURL } from '@/utils/lnurl'
import { isRecord } from '@/utils/object'
import { hasBitcoinPrefix, stripBitcoinPrefix } from '@/utils/parse'
import { detectAndDecodeSeedQR } from '@/utils/seedqr'
import {
  validateAddress,
  validateExtendedKey,
  validateFingerprint
} from '@/utils/validation'
import { detectWif } from '@/utils/wif'

bitcoinjs.initEccLib(ecc)

function isBitcoinTransaction(data: string): boolean {
  try {
    const processedData = stripBitcoinPrefix(data.trim())
    bitcoinjs.Transaction.fromHex(processedData)
    return true
  } catch {
    return false
  }
}

export const CONTENT_TYPES = [
  'bitcoin_address',
  'bitcoin_uri',
  'bitcoin_wif',
  'bitcoin_bip38',
  'psbt',
  'bitcoin_transaction',
  'lightning_invoice',
  'lightning_address',
  'lightning_node',
  'lnurl',
  'lnd_rest_config',
  'ark_address',
  'ecash_token',
  'encrypted_backup',
  'bbqr_fragment',
  'seed_qr',
  'ur',
  'bitcoin_descriptor',
  'extended_public_key',
  'master_fingerprint',
  'nostr_npub',
  'nostr_nsec',
  'nostr_note',
  'nostr_nevent',
  'nostr_nprofile',
  'nostr_connect',
  'nostr_json',
  'incompatible',
  'unknown'
] as const

export type ContentType = (typeof CONTENT_TYPES)[number]

export type ContentContext =
  | 'all'
  | 'bitcoin'
  | 'lightning'
  | 'ark'
  | 'ecash'
  | 'nostr'
  | 'developer_recover'

export type DetectedContent = {
  type: ContentType
  raw: string
  cleaned: string
  metadata?: Record<string, unknown>
  isValid: boolean
}

function detectBitcoinContent(data: string): DetectedContent | null {
  const trimmed = data.trim()

  const imported = parseImportedDescriptorPayload(trimmed)
  if (imported) {
    return {
      cleaned: trimmed,
      isValid: true,
      metadata: {
        combined: imported.combined,
        derivedExternal: imported.derivedExternal,
        derivedInternal: imported.derivedInternal,
        external: imported.external,
        internal: imported.internal,
        isCombined: Boolean(imported.combined)
      },
      raw: data,
      type: 'bitcoin_descriptor'
    }
  }

  if (isBip38(trimmed)) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'bitcoin_bip38'
    }
  }

  const detectedWif = detectWif(trimmed)
  if (detectedWif.ok) {
    return {
      cleaned: trimmed,
      isValid: true,
      metadata: {
        compressed: detectedWif.compressed,
        isMainnet: detectedWif.isMainnet
      },
      raw: data,
      type: 'bitcoin_wif'
    }
  }

  if (isPSBT(trimmed)) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'psbt'
    }
  }

  const transactionData = stripBitcoinPrefix(trimmed)
  if (isBitcoinTransaction(transactionData)) {
    return {
      cleaned: transactionData,
      isValid: true,
      raw: data,
      type: 'bitcoin_transaction'
    }
  }

  if (validateExtendedKey(parseXpubInput(trimmed).xpub)) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'extended_public_key'
    }
  }

  if (validateFingerprint(trimmed)) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'master_fingerprint'
    }
  }

  if (isBitcoinUri(trimmed)) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'bitcoin_uri'
    }
  }

  if (hasBitcoinPrefix(trimmed)) {
    const [address] = stripBitcoinPrefix(trimmed).split('?')
    if (validateAddress(address)) {
      return {
        cleaned: trimmed,
        isValid: true,
        raw: data,
        type: 'bitcoin_uri'
      }
    }
  }

  if (validateAddress(trimmed)) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'bitcoin_address'
    }
  }

  const addressMatch = trimmed.match(/^([a-zA-Z0-9]{26,62})(\?.*)?$/)
  if (addressMatch) {
    const [, addressPart] = addressMatch
    if (validateAddress(addressPart)) {
      return {
        cleaned: trimmed,
        isValid: true,
        raw: data,
        type: 'bitcoin_uri'
      }
    }
  }

  return null
}

function stripSchemePrefix(data: string): string {
  const lower = data.toLowerCase()
  if (lower.startsWith('web+cashu:')) {
    return data.slice('web+cashu:'.length)
  }
  if (lower.startsWith('lightning:')) {
    return data.slice('lightning:'.length)
  }
  if (lower.startsWith('cashu:')) {
    return data.slice(6)
  }
  return data
}

function normalizeCashuTokenPrefix(token: string): string {
  const m = token.match(/^(cashu)([ab])(.*)$/i)
  if (!m) {
    return token
  }
  return `cashu${m[2].toUpperCase()}${m[3]}`
}

function safeDecodeUriComponent(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/**
 * Returns a Cashu token substring when the input embeds `cashuA…` / `cashuB…`
 * (e.g. `https://wallet.example/e/cashuB…`). Returns null if no marker exists.
 */
export function extractCashuTokenFromString(data: string): string | null {
  const stripped = stripSchemePrefix(data.trim())
  const matchIndex = stripped.search(/cashu[AB]/i)
  if (matchIndex === -1) {
    return null
  }

  const sliced = stripped.slice(matchIndex)
  const run = sliced.match(/^(cashu[AB][A-Za-z0-9+/=_%-]*)/i)
  if (!run) {
    return null
  }
  const [, raw] = run

  return normalizeCashuTokenPrefix(safeDecodeUriComponent(raw))
}

/** Strips wallet URLs / schemes so paste and decode always see a raw token. */
export function prepareEcashTokenInput(data: string): string {
  return extractCashuTokenFromString(data) ?? stripSchemePrefix(data.trim())
}

export function preprocessByContext(
  text: string,
  context: ContentContext
): string {
  if (context === 'bitcoin') {
    return stripBitcoinPrefix(text)
  }
  if (context === 'ecash') {
    return prepareEcashTokenInput(text)
  }
  return text
}

function detectArkContent(data: string): DetectedContent | null {
  const trimmed = data.trim()
  const validation = validateArkAddressWithNetwork(trimmed)
  if (!validation.isValid) {
    return null
  }
  return {
    cleaned: trimmed,
    isValid: true,
    metadata: {
      network: validation.network
    },
    raw: data,
    type: 'ark_address'
  }
}

function detectLndRestConfigConnectionString(
  data: string
): DetectedContent | null {
  if (!parseLndConnectionInput(data)) {
    return null
  }
  const trimmed = data.trim()
  return {
    cleaned: trimmed,
    isValid: true,
    raw: data,
    type: 'lnd_rest_config'
  }
}

function detectLightningContent(data: string): DetectedContent | null {
  const trimmed = stripSchemePrefix(data.trim())
  const lowerTrimmed = trimmed.toLowerCase()

  // Check for BOLT11 invoices using bip-321 validation
  // This handles all networks: mainnet (lnbc), testnet (lntb), regtest (lnbcrt), signet (lntbs)
  if (
    lowerTrimmed.startsWith('lnbc') ||
    lowerTrimmed.startsWith('lntb') ||
    lowerTrimmed.startsWith('lnbcrt') ||
    lowerTrimmed.startsWith('lntbs')
  ) {
    const validation = validateLightning(lowerTrimmed)
    if (validation.isValid) {
      return {
        cleaned: trimmed,
        isValid: true,
        metadata: {
          network: validation.appNetwork
        },
        raw: data,
        type: 'lightning_invoice'
      }
    }
    // Even if validation fails, still detect as lightning invoice
    // to allow the user to see the content type
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'lightning_invoice'
    }
  }

  if (lowerTrimmed.startsWith('lno')) {
    const validation = validateBolt12(lowerTrimmed)
    return {
      cleaned: trimmed,
      isValid: validation.isValid,
      metadata: {
        isBolt12: true,
        isValid: validation.isValid
      },
      raw: data,
      type: 'lightning_invoice'
    }
  }

  if (isLNURL(lowerTrimmed)) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'lnurl'
    }
  }

  const parsedNode = parseLndPeerUri(data.trim())
  if (parsedNode?.host) {
    return {
      cleaned: formatParsedLndPeer(parsedNode),
      isValid: true,
      raw: data,
      type: 'lightning_node'
    }
  }

  if (isLightningAddress(trimmed)) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'lightning_address'
    }
  }

  return null
}

function detectEcashContent(data: string): DetectedContent | null {
  const trimmed = prepareEcashTokenInput(data)

  if (!trimmed.startsWith('cashuA') && !trimmed.startsWith('cashuB')) {
    return null
  }

  const version = trimmed.startsWith('cashuA') ? 'v3' : 'v4'
  const token = readEcashToken(trimmed)
  if (!token) {
    return {
      cleaned: trimmed,
      isValid: false,
      metadata: { version },
      raw: data,
      type: 'ecash_token'
    }
  }
  return {
    cleaned: trimmed,
    isValid: true,
    metadata: {
      mint: token.mint,
      proofs: token.proofAmounts.length,
      version
    },
    raw: data,
    type: 'ecash_token'
  }
}

function stripNostrPrefix(data: string): string {
  const lower = data.toLowerCase()
  if (lower.startsWith('nostr:')) {
    return data.slice(6)
  }
  return data
}

function detectNostrContent(data: string): DetectedContent | null {
  const trimmed = stripNostrPrefix(data.trim())
  const lower = trimmed.toLowerCase()

  if (lower.startsWith('nostrconnect://')) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'nostr_connect'
    }
  }

  if (
    lower.startsWith('npub1') &&
    trimmed.length >= NOSTR_BECH32_ID_MIN_LENGTH
  ) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'nostr_npub'
    }
  }

  if (
    lower.startsWith('nsec1') &&
    trimmed.length >= NOSTR_BECH32_ID_MIN_LENGTH
  ) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'nostr_nsec'
    }
  }

  if (
    lower.startsWith('note1') &&
    trimmed.length >= NOSTR_BECH32_ID_MIN_LENGTH
  ) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'nostr_note'
    }
  }

  if (
    lower.startsWith('nevent1') &&
    trimmed.length >= NOSTR_BECH32_ID_MIN_LENGTH
  ) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'nostr_nevent'
    }
  }

  if (
    lower.startsWith('nprofile1') &&
    trimmed.length >= NOSTR_BECH32_ID_MIN_LENGTH
  ) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'nostr_nprofile'
    }
  }

  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (!isRecord(parsed)) {
      return null
    }
    const kind =
      typeof parsed.kind === 'number' ? parsed.kind : nostrKinds.ShortTextNote
    if (
      kind !== nostrKinds.ShortTextNote ||
      typeof parsed.content !== 'string'
    ) {
      return null
    }
    if (
      parsed.tags !== undefined &&
      (!Array.isArray(parsed.tags) ||
        !parsed.tags.every(
          (tag: unknown) =>
            Array.isArray(tag) &&
            tag.every((x: unknown) => typeof x === 'string')
        ))
    ) {
      return null
    }
    return {
      cleaned: trimmed,
      isValid: true,
      metadata: parsed,
      raw: data,
      type: 'nostr_json'
    }
  } catch {
    /* not JSON */
  }

  return null
}

function detectEncryptedBackupPayload(data: string): DetectedContent | null {
  const trimmed = data.trim()
  if (!trimmed) {
    return null
  }
  try {
    const payload: unknown = JSON.parse(trimmed)
    if (
      isRecord(payload) &&
      typeof payload.cipher === 'string' &&
      typeof payload.iv === 'string' &&
      typeof payload.salt === 'string'
    ) {
      return {
        cleaned: trimmed,
        isValid: true,
        raw: data,
        type: 'encrypted_backup'
      }
    }
  } catch {
    return null
  }
  return null
}

function detectImportContent(data: string): DetectedContent | null {
  const trimmed = data.trim()

  if (isBBQRFragment(trimmed)) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'bbqr_fragment'
    }
  }

  if (trimmed.toLowerCase().startsWith('ur:crypto-psbt/')) {
    return {
      cleaned: trimmed,
      isValid: true,
      raw: data,
      type: 'ur'
    }
  }

  const decodedSeed = detectAndDecodeSeedQR(trimmed)
  if (decodedSeed) {
    return {
      cleaned: trimmed,
      isValid: true,
      metadata: {
        mnemonic: decodedSeed
      },
      raw: data,
      type: 'seed_qr'
    }
  }

  return null
}

export function detectContentByContext(
  data: string,
  context: ContentContext
): DetectedContent {
  if (!data || data.trim().length === 0) {
    return {
      cleaned: data,
      isValid: false,
      raw: data,
      type: 'unknown'
    }
  }

  let detected: DetectedContent | null = null

  switch (context) {
    case 'all': {
      detected =
        detectArkContent(data) ||
        detectEcashContent(data) ||
        detectLndRestConfigConnectionString(data) ||
        detectLightningContent(data) ||
        detectNostrContent(data) ||
        detectBitcoinContent(data)
      break
    }
    case 'bitcoin': {
      detected = detectBitcoinContent(data)
      if (!detected) {
        detected = detectLightningContent(data) || detectEcashContent(data)
        if (detected) {
          detected.type = 'incompatible'
        }
      }
      break
    }
    case 'lightning': {
      detected =
        detectLndRestConfigConnectionString(data) ||
        detectLightningContent(data)
      if (!detected) {
        detected = detectBitcoinContent(data) || detectEcashContent(data)
        if (detected) {
          detected.type = 'incompatible'
        }
      }
      break
    }
    case 'ark': {
      detected = detectArkContent(data) || detectLightningContent(data)
      if (!detected) {
        const bitcoinDetected = detectBitcoinContent(data)
        if (
          bitcoinDetected?.type === 'bitcoin_uri' ||
          bitcoinDetected?.type === 'bitcoin_address'
        ) {
          detected = bitcoinDetected
        } else if (bitcoinDetected) {
          bitcoinDetected.type = 'incompatible'
          detected = bitcoinDetected
        } else {
          detected = detectEcashContent(data)
          if (detected) {
            detected.type = 'incompatible'
          }
        }
      }
      break
    }
    case 'ecash': {
      detected = detectEcashContent(data) || detectLightningContent(data)
      if (!detected) {
        detected = detectBitcoinContent(data)
        if (detected) {
          detected.type = 'incompatible'
        }
      }
      break
    }
    case 'nostr': {
      detected = detectNostrContent(data)
      if (!detected) {
        detected = detectLightningContent(data) || detectEcashContent(data)
      }
      break
    }
    case 'developer_recover': {
      detected = detectEncryptedBackupPayload(data)
      break
    }
    default: {
      break
    }
  }

  if (!detected && context !== 'developer_recover') {
    detected = detectImportContent(data)
  }

  if (!detected) {
    return {
      cleaned: data.trim(),
      isValid: false,
      raw: data,
      type: 'unknown'
    }
  }

  return detected
}

export function isContentTypeSupportedInContext(
  contentType: ContentType,
  context: ContentContext
): boolean {
  switch (context) {
    case 'all': {
      return (
        contentType !== 'unknown' &&
        contentType !== 'incompatible' &&
        contentType !== 'encrypted_backup'
      )
    }
    case 'bitcoin': {
      return [
        'bitcoin_address',
        'bitcoin_uri',
        'bitcoin_wif',
        'bitcoin_bip38',
        'psbt',
        'bitcoin_descriptor',
        'extended_public_key',
        'master_fingerprint'
      ].includes(contentType)
    }
    case 'lightning': {
      return [
        'lightning_invoice',
        'lnurl',
        'lightning_address',
        'lightning_node',
        'lnd_rest_config'
      ].includes(contentType)
    }
    case 'ark': {
      return [
        'ark_address',
        'lightning_invoice',
        'lnurl',
        'lightning_address',
        'bitcoin_address',
        'bitcoin_uri'
      ].includes(contentType)
    }
    case 'ecash': {
      return ['ecash_token', 'lightning_invoice', 'lnurl'].includes(contentType)
    }
    case 'nostr': {
      return [
        'nostr_connect',
        'nostr_npub',
        'nostr_nsec',
        'nostr_note',
        'nostr_nevent',
        'nostr_nprofile',
        'nostr_json'
      ].includes(contentType)
    }
    case 'developer_recover': {
      return contentType === 'encrypted_backup'
    }
    default: {
      return false
    }
  }
}

export function getContentTypeDescription(contentType: ContentType): string {
  switch (contentType) {
    case 'bitcoin_address': {
      return 'Bitcoin Address'
    }
    case 'bitcoin_uri': {
      return 'Bitcoin Payment Request'
    }
    case 'bitcoin_wif': {
      return 'Bitcoin Private Key (WIF)'
    }
    case 'bitcoin_bip38': {
      return 'Encrypted Bitcoin Private Key (BIP38)'
    }
    case 'psbt': {
      return 'Partially Signed Bitcoin Transaction'
    }
    case 'bitcoin_descriptor': {
      return 'Bitcoin Descriptor'
    }
    case 'extended_public_key': {
      return 'Extended Public Key'
    }
    case 'master_fingerprint': {
      return 'Master Fingerprint'
    }
    case 'incompatible': {
      return 'Incompatible Content'
    }
    case 'lightning_invoice': {
      return 'Lightning Network Invoice'
    }
    case 'lightning_address': {
      return 'Lightning Address'
    }
    case 'lightning_node': {
      return 'Lightning Node URI'
    }
    case 'lnurl': {
      return 'LNURL Payment Request'
    }
    case 'lnd_rest_config': {
      return 'LND REST API Config'
    }
    case 'ark_address': {
      return 'Ark Address'
    }
    case 'ecash_token': {
      return 'Ecash Token'
    }
    case 'encrypted_backup': {
      return 'Encrypted Backup'
    }
    case 'bbqr_fragment': {
      return 'BBQR Fragment'
    }
    case 'seed_qr': {
      return 'Seed Phrase QR Code'
    }
    case 'ur': {
      return 'Universal Resource'
    }
    case 'nostr_npub': {
      return 'Nostr Public Key'
    }
    case 'nostr_nsec': {
      return 'Nostr Private Key'
    }
    case 'nostr_note': {
      return 'Nostr Note'
    }
    case 'nostr_nevent': {
      return 'Nostr Event'
    }
    case 'nostr_nprofile': {
      return 'Nostr Profile'
    }
    case 'nostr_connect': {
      return 'Nostr Connect Request'
    }
    case 'nostr_json': {
      return 'Nostr JSON Note'
    }
    case 'unknown': {
      return 'Unknown Content'
    }
    default: {
      return 'Unknown Content'
    }
  }
}
