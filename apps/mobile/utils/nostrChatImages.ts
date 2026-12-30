import QuickCrypto, {
  Buffer as QuickCryptoBuffer
} from 'react-native-quick-crypto'
import { z } from 'zod'

import { withNetworkEvent } from '@/api/networkLog/recorder'
import { getNostrTagValue } from '@/utils/nostrEvent'
import {
  extractImageUrlsFromNote,
  stripImageUrlsFromContent
} from '@/utils/nostrNoteMedia'
import { isHttpsUrl } from '@/utils/url'

export const CHAT_IMAGES_MAX = 4
export const CHAT_ENCRYPTED_IMAGE_MAX_BYTES = 10 * 1024 * 1024
export const CHAT_ENCRYPTED_IMAGE_TIMEOUT_MS = 30_000

const CHAT_ENCRYPTED_IMAGE_PREFIX = 'ss-nip17-file:'
const AES_GCM_TAG_BYTES = 16
const AES_GCM_KEY_BYTES = new Set([16, 24, 32])
const AES_GCM_NONCE_BYTES = new Set([12, 16])
const HEX_RE = /^[0-9a-f]+$/i
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i
const SUPPORTED_IMAGE_MIMES = new Set([
  'image/avif',
  'image/bmp',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp'
])

// Inline data:image/...;base64,... URIs (standard or url-safe base64, optional
// whitespace inside the payload is disallowed so surrounding prose stays put).
const DATA_IMAGE_URI_RE =
  /data:(image\/(?:png|jpeg|jpg|gif|webp|avif|bmp));base64,[A-Za-z0-9+/_=-]{16,}/gi
const MARKDOWN_DATA_IMAGE_RE =
  /!\[[^\]]*]\((data:image\/(?:png|jpeg|jpg|gif|webp|avif|bmp);base64,[A-Za-z0-9+/_=-]{16,})\)/gi

const EncryptedChatImageSchema = z.object({
  algorithm: z.literal('aes-gcm'),
  fallbacks: z.array(z.string()).default([]),
  key: z.string().min(1),
  mime: z.string().min(1),
  nonce: z.string().min(1),
  ox: z.string().optional(),
  size: z.number().optional(),
  url: z.string().min(1),
  x: z.string().optional()
})

export type EncryptedChatImage = z.infer<typeof EncryptedChatImageSchema>

export type ChatImageAttachment =
  | { kind: 'uri'; uri: string }
  | { kind: 'encrypted'; file: EncryptedChatImage }

function getTagValues(tags: unknown, name: string): string[] {
  if (!Array.isArray(tags)) {
    return []
  }
  return tags
    .filter(
      (candidate): candidate is string[] =>
        Array.isArray(candidate) &&
        candidate[0] === name &&
        typeof candidate[1] === 'string'
    )
    .map((tag) => tag[1])
}

/** Accepts hex or base64(url) because NIP-17 clients disagree on encoding. */
function decodeKeyOrNonce(
  value: string,
  validLengths: Set<number>
): Uint8Array | null {
  const trimmed = value.trim()
  if (trimmed.length === 0) {
    return null
  }
  if (HEX_RE.test(trimmed) && trimmed.length % 2 === 0) {
    const hexBytes = Buffer.from(trimmed, 'hex')
    if (validLengths.has(hexBytes.length)) {
      return new Uint8Array(hexBytes)
    }
  }
  const normalized = trimmed.replaceAll('-', '+').replaceAll('_', '/')
  const b64Bytes = Buffer.from(normalized, 'base64')
  if (validLengths.has(b64Bytes.length)) {
    return new Uint8Array(b64Bytes)
  }
  return null
}

/**
 * Parses a NIP-17 kind 15 encrypted image rumor into our compact descriptor.
 * Returns null for non-images, non-https URLs, or unsupported encryption.
 */
function parseNip17ImageRumor(
  content: string,
  tags: unknown
): EncryptedChatImage | null {
  const url = content.trim()
  if (!isHttpsUrl(url)) {
    return null
  }
  const mime = (getNostrTagValue(tags, 'file-type') ?? '').toLowerCase()
  if (!SUPPORTED_IMAGE_MIMES.has(mime)) {
    return null
  }
  const algorithm = (
    getNostrTagValue(tags, 'encryption-algorithm') ?? ''
  ).toLowerCase()
  if (algorithm !== 'aes-gcm') {
    return null
  }
  const key = getNostrTagValue(tags, 'decryption-key') ?? ''
  const nonce = getNostrTagValue(tags, 'decryption-nonce') ?? ''
  if (
    !decodeKeyOrNonce(key, AES_GCM_KEY_BYTES) ||
    !decodeKeyOrNonce(nonce, AES_GCM_NONCE_BYTES)
  ) {
    return null
  }
  const x = getNostrTagValue(tags, 'x')?.toLowerCase()
  const ox = getNostrTagValue(tags, 'ox')?.toLowerCase()
  const rawSize = Number(getNostrTagValue(tags, 'size') ?? 0)
  const size = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : undefined
  const fallbacks = getTagValues(tags, 'fallback').filter(isHttpsUrl)
  return {
    algorithm: 'aes-gcm',
    fallbacks,
    key,
    mime,
    nonce,
    ...(ox && SHA256_HEX_RE.test(ox) ? { ox } : {}),
    ...(size ? { size } : {}),
    url,
    ...(x && SHA256_HEX_RE.test(x) ? { x } : {})
  }
}

function serializeEncryptedChatImage(file: EncryptedChatImage): string {
  return `${CHAT_ENCRYPTED_IMAGE_PREFIX}${JSON.stringify(file)}`
}

function parseEncryptedChatImageContent(
  content: string
): EncryptedChatImage | null {
  if (!content.startsWith(CHAT_ENCRYPTED_IMAGE_PREFIX)) {
    return null
  }
  try {
    const parsed = EncryptedChatImageSchema.safeParse(
      JSON.parse(content.slice(CHAT_ENCRYPTED_IMAGE_PREFIX.length))
    )
    if (
      !parsed.success ||
      !isHttpsUrl(parsed.data.url) ||
      !SUPPORTED_IMAGE_MIMES.has(parsed.data.mime.toLowerCase())
    ) {
      return null
    }
    return {
      ...parsed.data,
      fallbacks: parsed.data.fallbacks.filter(isHttpsUrl),
      mime: parsed.data.mime.toLowerCase()
    }
  } catch {
    return null
  }
}

function isEncryptedChatImageContent(content: string): boolean {
  return parseEncryptedChatImageContent(content) !== null
}

/**
 * Normalizes a `data:image/...;base64,...` URI (converting url-safe base64 to
 * standard base64 with padding) so React Native `<Image>` can decode it.
 */
function normalizeDataImageUri(raw: string): string {
  const commaIndex = raw.indexOf(',')
  if (commaIndex === -1) {
    return raw
  }
  const header = raw.slice(0, commaIndex + 1)
  const payload = raw
    .slice(commaIndex + 1)
    .replaceAll('-', '+')
    .replaceAll('_', '/')
  const pad = (4 - (payload.length % 4)) % 4
  return `${header}${payload}${'='.repeat(pad)}`
}

/**
 * Extracts inline image attachments from chat message content:
 * - NIP-17 kind 15 encrypted images (serialized by ingest)
 * - HTTP(S) image URLs (bare or markdown `![](url)`)
 * - Base64-encoded `data:image/...;base64,...` URIs (bare or markdown)
 *
 * Also returns the remaining text with already-rendered image URLs stripped so
 * they aren't duplicated as raw text above the image.
 */
function parseChatMessageImages(content: string): {
  images: ChatImageAttachment[]
  text: string
} {
  const encrypted = parseEncryptedChatImageContent(content)
  if (encrypted) {
    return {
      images: [{ file: encrypted, kind: 'encrypted' }],
      text: ''
    }
  }

  const images: ChatImageAttachment[] = []
  const seen = new Set<string>()
  const rawDataUris: string[] = []

  const pushUri = (uri: string, rawMatch?: string) => {
    if (images.length >= CHAT_IMAGES_MAX || seen.has(uri)) {
      return
    }
    seen.add(uri)
    images.push({ kind: 'uri', uri })
    if (rawMatch) {
      rawDataUris.push(rawMatch)
    }
  }

  for (const [, raw] of content.matchAll(MARKDOWN_DATA_IMAGE_RE)) {
    pushUri(normalizeDataImageUri(raw), raw)
  }

  for (const [raw] of content.matchAll(DATA_IMAGE_URI_RE)) {
    pushUri(normalizeDataImageUri(raw), raw)
  }

  const httpUrls = extractImageUrlsFromNote(content, [])
  for (const url of httpUrls) {
    pushUri(url)
  }

  if (images.length === 0) {
    return { images, text: content }
  }

  const rawDataSet = new Set(rawDataUris)
  const withoutDataMarkdown = content.replace(
    MARKDOWN_DATA_IMAGE_RE,
    (match, uri: string) => (rawDataSet.has(uri) ? '' : match)
  )
  const withoutDataBare = withoutDataMarkdown.replace(
    DATA_IMAGE_URI_RE,
    (match) => (rawDataSet.has(match) ? '' : match)
  )
  const stripped = stripImageUrlsFromContent(withoutDataBare, httpUrls)
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim()
  return { images, text: stripped }
}

function sha256Hex(bytes: Uint8Array): string {
  const hash = QuickCrypto.createHash('sha256')
  hash.update(bytes)
  return hash.digest('hex')
}

function decryptAesGcmBytes(
  ciphertext: Uint8Array,
  key: Uint8Array,
  nonce: Uint8Array
): Uint8Array {
  if (ciphertext.length <= AES_GCM_TAG_BYTES) {
    throw new Error('Ciphertext too short')
  }
  const body = ciphertext.subarray(0, ciphertext.length - AES_GCM_TAG_BYTES)
  const authTag = ciphertext.subarray(ciphertext.length - AES_GCM_TAG_BYTES)
  const decipher = QuickCrypto.createDecipheriv(
    `aes-${key.length * 8}-gcm`,
    key,
    nonce
  )
  decipher.setAuthTag(QuickCryptoBuffer.from(authTag))
  const first = decipher.update(body)
  const rest = decipher.final()
  return Uint8Array.from(Buffer.concat([Buffer.from(first), Buffer.from(rest)]))
}

async function fetchCiphertext(url: string): Promise<Uint8Array> {
  if (!isHttpsUrl(url)) {
    throw new Error('Encrypted image URL must be https')
  }
  const controller = new AbortController()
  const timer = setTimeout(
    () => controller.abort(),
    CHAT_ENCRYPTED_IMAGE_TIMEOUT_MS
  )
  try {
    const response = await withNetworkEvent(
      { event: 'nostrImageFetch', timeoutMs: CHAT_ENCRYPTED_IMAGE_TIMEOUT_MS },
      () =>
        fetch(url, {
          signal: controller.signal
        })
    )
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    const declared = Number(response.headers.get('content-length') ?? 0)
    if (declared > CHAT_ENCRYPTED_IMAGE_MAX_BYTES + 64) {
      throw new Error('Encrypted image exceeds size limit')
    }
    const buffer = await response.arrayBuffer()
    if (buffer.byteLength > CHAT_ENCRYPTED_IMAGE_MAX_BYTES + 64) {
      throw new Error('Encrypted image exceeds size limit')
    }
    return new Uint8Array(buffer)
  } finally {
    clearTimeout(timer)
  }
}

async function fetchFirstCiphertext(urls: string[]): Promise<Uint8Array> {
  const errors: unknown[] = []
  for (const url of urls) {
    try {
      return await fetchCiphertext(url)
    } catch (error) {
      errors.push(error)
    }
  }
  const lastError = errors.at(-1)
  throw lastError instanceof Error
    ? lastError
    : new Error('Could not download encrypted image')
}

/**
 * Downloads, hash-checks and decrypts a NIP-17 kind 15 encrypted image,
 * returning a `data:<mime>;base64,...` URI ready for `<Image>`.
 */
async function fetchAndDecryptChatImage(
  file: EncryptedChatImage
): Promise<string> {
  const key = decodeKeyOrNonce(file.key, AES_GCM_KEY_BYTES)
  const nonce = decodeKeyOrNonce(file.nonce, AES_GCM_NONCE_BYTES)
  if (!key || !nonce) {
    throw new Error('Invalid decryption key or nonce')
  }
  if (file.size && file.size > CHAT_ENCRYPTED_IMAGE_MAX_BYTES) {
    throw new Error('Encrypted image exceeds size limit')
  }
  const ciphertext = await fetchFirstCiphertext([file.url, ...file.fallbacks])
  if (file.x && sha256Hex(ciphertext) !== file.x) {
    throw new Error('Ciphertext hash mismatch')
  }
  const plaintext = decryptAesGcmBytes(ciphertext, key, nonce)
  if (file.ox && sha256Hex(plaintext) !== file.ox) {
    throw new Error('Plaintext hash mismatch')
  }
  return `data:${file.mime};base64,${Buffer.from(plaintext).toString('base64')}`
}

export {
  decryptAesGcmBytes,
  fetchAndDecryptChatImage,
  isEncryptedChatImageContent,
  normalizeDataImageUri,
  parseChatMessageImages,
  parseEncryptedChatImageContent,
  parseNip17ImageRumor,
  serializeEncryptedChatImage
}
