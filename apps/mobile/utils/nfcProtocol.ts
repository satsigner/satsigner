import { sha256 } from '@noble/hashes/sha2'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils'
import { constants, deflate, Inflate } from 'pako'

import {
  NFC_APDU_OVERHEAD_BYTES,
  NFC_CLA_PROPRIETARY,
  NFC_CLA_STANDARD,
  NFC_ENVELOPE_HEADER_BYTES,
  NFC_EXTENDED_1K_CHUNK_BYTES,
  NFC_EXTENDED_4K_CHUNK_BYTES,
  NFC_FLAG_COMPRESSED_DEFLATE,
  NFC_INS_ACK_COMPLETE,
  NFC_INS_READ_CHUNK,
  NFC_INS_SELECT,
  NFC_MAX_ENVELOPE_BYTES,
  NFC_MAX_PAYLOAD_BYTES,
  NFC_MIN_COMPRESS_BYTES,
  NFC_PAYLOAD_KIND_CODE,
  NFC_PROTOCOL_MAGIC,
  NFC_PROTOCOL_VERSION,
  NFC_SATSIGNER_AID_BYTES,
  NFC_SHORT_APDU_CHUNK_BYTES,
  NFC_SW_OK_1,
  NFC_SW_OK_2
} from '@/constants/nfc'
import type {
  NfcChunkMode,
  NfcPayloadKind,
  NfcTransferProgress
} from '@/types/models/Nfc'

export class NfcProtocolError extends Error {
  name = 'NfcProtocolError'
}

export class NfcIntegrityError extends NfcProtocolError {
  name = 'NfcIntegrityError'
}

export type EncodedNfcEnvelope = {
  compressed: boolean
  envelopeBytes: Uint8Array
  kind: NfcPayloadKind
  rawByteLength: number
  sha256Hex: string
  transferIdHash: number
  wireByteLength: number
}

export type DecodedNfcEnvelope = {
  compressed: boolean
  dataBytes: Uint8Array
  kind: NfcPayloadKind
  rawByteLength: number
  sha256Hex: string
  text: string
  wireByteLength: number
}

export type SelectSatsignerResponse = {
  flags: number
  maxChunkHint: number
  totalLength: number
  transferIdHash: number
  version: number
}

const CODE_TO_KIND: Record<number, NfcPayloadKind> = {
  [NFC_PAYLOAD_KIND_CODE.text]: 'text',
  [NFC_PAYLOAD_KIND_CODE.address]: 'address',
  [NFC_PAYLOAD_KIND_CODE.invoice]: 'invoice',
  [NFC_PAYLOAD_KIND_CODE.cashu]: 'cashu',
  [NFC_PAYLOAD_KIND_CODE.psbt]: 'psbt',
  [NFC_PAYLOAD_KIND_CODE.labels]: 'labels',
  [NFC_PAYLOAD_KIND_CODE.backup]: 'backup',
  [NFC_PAYLOAD_KIND_CODE.binary]: 'binary'
}

function readUint32BE(bytes: Uint8Array | number[], offset: number): number {
  const b0 = bytes[offset] & 0xff
  const b1 = bytes[offset + 1] & 0xff
  const b2 = bytes[offset + 2] & 0xff
  const b3 = bytes[offset + 3] & 0xff
  return b0 * 0x01_00_00_00 + ((b1 << 16) | (b2 << 8) | b3)
}

function writeUint32BE(target: Uint8Array, offset: number, value: number) {
  target[offset] = (value >>> 24) & 0xff
  target[offset + 1] = (value >>> 16) & 0xff
  target[offset + 2] = (value >>> 8) & 0xff
  target[offset + 3] = value & 0xff
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false
  }
  return a.every((byte, index) => byte === b[index])
}

function inflateToDeclaredLength(
  body: Uint8Array,
  declaredLength: number
): Uint8Array {
  const output = new Uint8Array(declaredLength)
  const stream: { endStatus: number | null; offset: number } = {
    endStatus: null,
    offset: 0
  }
  const inflator = new Inflate()
  inflator.onData = (chunk) => {
    const bytes = new Uint8Array(chunk)
    if (stream.offset + bytes.length > declaredLength) {
      throw new NfcIntegrityError(
        `Decoded payload exceeds declared length of ${declaredLength} bytes`
      )
    }
    output.set(bytes, stream.offset)
    stream.offset += bytes.length
  }
  // pako only calls onEnd once the stream finishes or fails; a body cut
  // short before its trailer returns from push() without either.
  inflator.onEnd = (status) => {
    stream.endStatus = status
  }
  inflator.push(body, true)
  if (stream.endStatus === null) {
    throw new NfcProtocolError('NFC payload compressed stream ended early')
  }
  if (stream.endStatus !== constants.Z_OK) {
    throw new NfcProtocolError(
      `Failed to inflate NFC payload (zlib status ${stream.endStatus})`
    )
  }
  return output.subarray(0, stream.offset)
}

export function exceedsNfcPayloadLimit(text: string): boolean {
  return Buffer.byteLength(text, 'utf8') > NFC_MAX_PAYLOAD_BYTES
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('utf8')
}

export function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64')
}

export function encodeTransferEnvelope(
  data: string | Uint8Array,
  kind: NfcPayloadKind = 'text',
  options: { compress?: boolean } = {}
): EncodedNfcEnvelope {
  const rawBytes = typeof data === 'string' ? utf8ToBytes(data) : data
  if (rawBytes.length > NFC_MAX_PAYLOAD_BYTES) {
    throw new NfcProtocolError(
      `Payload exceeds maximum NFC payload size (${NFC_MAX_PAYLOAD_BYTES} bytes)`
    )
  }
  const digest = sha256(rawBytes)
  const sha256Hex = bytesToHex(digest)

  const shouldTryCompress =
    options.compress !== false && rawBytes.length >= NFC_MIN_COMPRESS_BYTES
  const deflated = shouldTryCompress ? deflate(rawBytes) : null
  const useCompressed = deflated !== null && deflated.length < rawBytes.length
  const body = useCompressed ? deflated : rawBytes

  const envelopeBytes = new Uint8Array(NFC_ENVELOPE_HEADER_BYTES + body.length)
  if (envelopeBytes.length > NFC_MAX_ENVELOPE_BYTES) {
    throw new NfcProtocolError(
      `Payload exceeds maximum NFC transfer size (${NFC_MAX_ENVELOPE_BYTES} bytes)`
    )
  }

  envelopeBytes.set(NFC_PROTOCOL_MAGIC, 0)
  envelopeBytes[4] = NFC_PROTOCOL_VERSION
  envelopeBytes[5] = useCompressed ? NFC_FLAG_COMPRESSED_DEFLATE : 0
  envelopeBytes[6] = NFC_PAYLOAD_KIND_CODE[kind]
  envelopeBytes[7] = 0
  writeUint32BE(envelopeBytes, 8, rawBytes.length)
  envelopeBytes.set(digest, 12)
  envelopeBytes.set(body, NFC_ENVELOPE_HEADER_BYTES)

  const transferIdHash = readUint32BE(digest, 0)

  return {
    compressed: useCompressed,
    envelopeBytes,
    kind,
    rawByteLength: rawBytes.length,
    sha256Hex,
    transferIdHash,
    wireByteLength: envelopeBytes.length
  }
}

export function decodeTransferEnvelope(
  envelopeBytes: Uint8Array
): DecodedNfcEnvelope {
  if (envelopeBytes.length < NFC_ENVELOPE_HEADER_BYTES) {
    throw new NfcProtocolError(
      `NFC envelope too short (${envelopeBytes.length} bytes)`
    )
  }

  const magicValid = NFC_PROTOCOL_MAGIC.every(
    (byte, index) => envelopeBytes[index] === byte
  )
  if (!magicValid) {
    throw new NfcProtocolError('Invalid Satsigner NFC envelope magic')
  }

  const [version, flags, kindCode] = envelopeBytes.subarray(4, 7)
  if (version !== NFC_PROTOCOL_VERSION) {
    throw new NfcProtocolError(`Unsupported NFC protocol version: ${version}`)
  }

  const compressed = (flags & NFC_FLAG_COMPRESSED_DEFLATE) !== 0
  const kind = CODE_TO_KIND[kindCode] ?? 'text'
  const expectedRawLength = readUint32BE(envelopeBytes, 8)
  if (expectedRawLength > NFC_MAX_PAYLOAD_BYTES) {
    throw new NfcProtocolError(
      `NFC payload declares ${expectedRawLength} bytes, above the ${NFC_MAX_PAYLOAD_BYTES} byte limit`
    )
  }
  const expectedDigest = envelopeBytes.subarray(12, 44)
  const body = envelopeBytes.subarray(NFC_ENVELOPE_HEADER_BYTES)

  const dataBytes = compressed
    ? inflateToDeclaredLength(body, expectedRawLength)
    : body
  if (dataBytes.length !== expectedRawLength) {
    throw new NfcIntegrityError(
      `Decoded length mismatch: expected ${expectedRawLength}, got ${dataBytes.length}`
    )
  }

  const actualDigest = sha256(dataBytes)
  if (!bytesEqual(actualDigest, expectedDigest)) {
    throw new NfcIntegrityError('SHA-256 verification failed')
  }

  return {
    compressed,
    dataBytes,
    kind,
    rawByteLength: dataBytes.length,
    sha256Hex: bytesToHex(actualDigest),
    text: bytesToUtf8(dataBytes),
    wireByteLength: envelopeBytes.length
  }
}

export function buildSelectSatsignerAidApdu(): number[] {
  return [
    NFC_CLA_STANDARD,
    NFC_INS_SELECT,
    0x04,
    0x00,
    NFC_SATSIGNER_AID_BYTES.length,
    ...NFC_SATSIGNER_AID_BYTES,
    0x00
  ]
}

export function isApduSuccess(response: number[]): boolean {
  if (response.length < 2) {
    return false
  }
  return response.at(-2) === NFC_SW_OK_1 && response.at(-1) === NFC_SW_OK_2
}

export function stripApduStatus(response: number[]): number[] {
  if (response.length < 2) {
    return []
  }
  return response.slice(0, -2)
}

export function formatApduStatusWord(response: number[]): string {
  if (response.length < 2) {
    return 'EMPTY'
  }
  const sw1 = (response.at(-2) ?? 0).toString(16).padStart(2, '0')
  const sw2 = (response.at(-1) ?? 0).toString(16).padStart(2, '0')
  return `${sw1}${sw2}`.toUpperCase()
}

export function parseSelectSatsignerResponse(
  response: number[]
): SelectSatsignerResponse | null {
  if (!isApduSuccess(response)) {
    return null
  }
  const data = stripApduStatus(response)
  if (data.length < 12) {
    return null
  }
  const version = data[0] & 0xff
  const flags = data[1] & 0xff
  const totalLength = readUint32BE(data, 2)
  const maxChunkHint = ((data[6] & 0xff) << 8) | (data[7] & 0xff)
  const transferIdHash = readUint32BE(data, 8)
  return {
    flags,
    maxChunkHint,
    totalLength,
    transferIdHash,
    version
  }
}

export function buildReadChunkApdu(offset: number, length: number): number[] {
  const clampedLen = Math.max(1, Math.min(length, NFC_EXTENDED_4K_CHUNK_BYTES))
  return [
    NFC_CLA_PROPRIETARY,
    NFC_INS_READ_CHUNK,
    0x00,
    0x00,
    0x06,
    (offset >>> 24) & 0xff,
    (offset >>> 16) & 0xff,
    (offset >>> 8) & 0xff,
    offset & 0xff,
    (clampedLen >>> 8) & 0xff,
    clampedLen & 0xff
  ]
}

export function buildAckCompleteApdu(): number[] {
  return [NFC_CLA_PROPRIETARY, NFC_INS_ACK_COMPLETE, 0x00, 0x00]
}

export function resolveChunkSize(
  maxTransceiveLength: number | null,
  mode: NfcChunkMode = 'auto'
): number {
  const safeHardwareCap =
    maxTransceiveLength && maxTransceiveLength > NFC_APDU_OVERHEAD_BYTES
      ? maxTransceiveLength - NFC_APDU_OVERHEAD_BYTES
      : NFC_SHORT_APDU_CHUNK_BYTES

  if (mode === 'short') {
    return Math.min(NFC_SHORT_APDU_CHUNK_BYTES, safeHardwareCap)
  }
  if (mode === 'extended1k') {
    return Math.min(NFC_EXTENDED_1K_CHUNK_BYTES, safeHardwareCap)
  }
  if (mode === 'extended4k') {
    return Math.min(NFC_EXTENDED_4K_CHUNK_BYTES, safeHardwareCap)
  }

  // Auto mode: cap at 1024B when the controller supports extended-length APDUs,
  // otherwise fall back cleanly to 240B short APDUs.
  if (safeHardwareCap >= NFC_EXTENDED_1K_CHUNK_BYTES) {
    return NFC_EXTENDED_1K_CHUNK_BYTES
  }
  return Math.max(64, Math.min(NFC_SHORT_APDU_CHUNK_BYTES, safeHardwareCap))
}

export function computeThroughputBytesPerSec(
  bytes: number,
  elapsedMs: number
): number {
  if (bytes <= 0 || elapsedMs <= 0) {
    return 0
  }
  return Math.round((bytes * 1000) / elapsedMs)
}

export function getTransferProgressPercent(
  progress: NfcTransferProgress | null
): number {
  if (!progress || progress.totalBytes <= 0) {
    return 0
  }
  return Math.min(
    100,
    Math.round((progress.bytesTransferred / progress.totalBytes) * 100)
  )
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}
