import { sha256 } from '@noble/hashes/sha2'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils'
import { constants, deflate, Inflate } from 'pako'

import {
  QR_BENCHMARK_FRAGMENT_MAX,
  QR_MAX_DATA_SIZE,
  QR_TRANSFER_MAX_INFLATED_BYTES
} from '@/constants/qr'
import {
  BBQRFileTypes,
  createBBQRChunks,
  decodeBBQRChunks,
  isBBQRFragment
} from '@/utils/bbqr'
import { createURBytesEncoder, createURStreamDecoder } from '@/utils/ur'
import type { URFragmentEmitter, URStreamDecoder } from '@/utils/ur'

export type QrTransferProtocol = 'ur' | 'ur-deflate' | 'bbqr' | 'raw'

export type QrStreamStatus = 'idle' | 'scanning' | 'complete' | 'error'

export type QrStreamSnapshot = {
  bytesPerSecond: number
  detectedProtocol: QrTransferProtocol | 'single' | null
  elapsedMs: number
  fountainPartsReceived: number
  framesPerSecond: number
  framesScanned: number
  progress: number
  receivedParts: number
  scannedIndices: number[]
  status: QrStreamStatus
  totalParts: number
  uniqueParts: number
}

export type QrTransferResult = {
  bytesPerSecond: number
  compressedByteLength: number | null
  elapsedMs: number
  fountainPartsReceived: number
  framesPerSecond: number
  framesScanned: number
  payload: string
  protocol: QrTransferProtocol | 'single'
  rawByteLength: number
  sha256Hex: string
  totalParts: number
  uniqueParts: number
}

export type QrEncoderSession = {
  compressedByteLength: number | null
  estimatedFrameChars: number
  isMultiPart: boolean
  nextFrame: () => string
  protocol: QrTransferProtocol
  rawByteLength: number
  sha256Hex: string
  totalLinearParts: number
}

export type QrStreamReceiver = {
  feed: (frame: string, nowMs?: number) => QrStreamSnapshot
  reset: () => void
  result: () => QrTransferResult | null
  snapshot: (nowMs?: number) => QrStreamSnapshot
}

// Prefix used inside UR:bytes payloads when Satsigner applies zlib deflate
// before UR fountain encoding (allows ~3-6x faster transfer of JSON, labels,
// PSBTs, and Cashu tokens while staying 100% standard UR:bytes on the wire).
const UR_DEFLATE_PREFIX = 'SSZ1:'
const UR_DEFLATE_LEVEL = 6
const FRAGMENT_SIZE_FLOOR = 40
// Room for the RAW `p{i}of{N} ` header in front of each chunk.
const RAW_FRAME_HEADER_RESERVE = 16

function isCompressedUrEnvelope(text: string): boolean {
  return text.startsWith(UR_DEFLATE_PREFIX)
}

function encodeUrDeflateEnvelope(payload: string): {
  compressedByteLength: number
  encodedText: string
} {
  const rawBytes = utf8ToBytes(payload)
  const compressed = deflate(rawBytes, { level: UR_DEFLATE_LEVEL })
  const base64 = Buffer.from(compressed).toString('base64')
  return {
    compressedByteLength: compressed.length,
    encodedText: `${UR_DEFLATE_PREFIX}${base64}`
  }
}

// Stops inflating past maxBytes so a crafted QR can't exhaust memory.
function inflateWithinLimit(compressed: Uint8Array, maxBytes: number) {
  const chunks: Uint8Array[] = []
  const stream: { endStatus: number | null; size: number } = {
    endStatus: null,
    size: 0
  }
  const inflator = new Inflate()
  inflator.onData = (chunk) => {
    const bytes = new Uint8Array(chunk)
    stream.size += bytes.length
    if (stream.size > maxBytes) {
      throw new Error(`Inflated QR payload exceeds ${maxBytes} bytes`)
    }
    chunks.push(bytes)
  }
  inflator.onEnd = (status) => {
    stream.endStatus = status
  }
  inflator.push(compressed, true)
  if (stream.endStatus !== constants.Z_OK) {
    throw new Error('Invalid zlib stream in QR payload')
  }
  return Buffer.concat(chunks)
}

function decodeUrDeflateEnvelope(text: string): {
  compressedByteLength: number
  payload: string
} {
  const base64 = text.slice(UR_DEFLATE_PREFIX.length)
  const compressed = new Uint8Array(Buffer.from(base64, 'base64'))
  const inflated = inflateWithinLimit(
    compressed,
    QR_TRANSFER_MAX_INFLATED_BYTES
  )
  return {
    compressedByteLength: compressed.length,
    payload: inflated.toString('utf8')
  }
}

type DecodedUrTransfer = {
  compressedByteLength: number | null
  payload: string
  protocol: 'ur' | 'ur-deflate'
}

function decodeUrTransferText(text: string): DecodedUrTransfer | null {
  if (!isCompressedUrEnvelope(text)) {
    return { compressedByteLength: null, payload: text, protocol: 'ur' }
  }
  try {
    return { ...decodeUrDeflateEnvelope(text), protocol: 'ur-deflate' }
  } catch {
    return null
  }
}

export function computePayloadSha256(payload: string): string {
  return bytesToHex(sha256(utf8ToBytes(payload)))
}

// QR capacity is counted in UTF-8 bytes, and a chunk boundary inside a code
// point would turn both halves into U+FFFD, so chunks end on whole code points.
function chunkTextByUtf8Bytes(text: string, maxBytes: number): string[] {
  const chunks: string[] = []
  let chunk = ''
  let chunkBytes = 0
  for (const codePoint of text) {
    const codePointBytes = Buffer.byteLength(codePoint, 'utf8')
    if (chunk && chunkBytes + codePointBytes > maxBytes) {
      chunks.push(chunk)
      chunk = ''
      chunkBytes = 0
    }
    chunk += codePoint
    chunkBytes += codePointBytes
  }
  chunks.push(chunk)
  return chunks
}

/**
 * Create a continuous animated QR encoder for any UTF-8 payload across all
 * four supported protocols:
 * - `ur`: standard UR:bytes fountain encoding (continuous XOR parity)
 * - `ur-deflate`: zlib-compressed UR:bytes fountain encoding (fastest for
 *   compressible payloads like BIP-329 labels, JSON, descriptors, PSBTs)
 * - `bbqr`: Coinkite BBQR (auto-zlib + base32, up to 1295 parts)
 * - `raw`: `p{i}of{N} <chunk>` plain UTF-8 chunking
 */
export function createQrEncoderSession(
  payload: string,
  protocol: QrTransferProtocol,
  fragmentSize: number
): QrEncoderSession {
  if (!payload) {
    throw new Error('Cannot encode empty QR payload')
  }

  const rawBytes = utf8ToBytes(payload)
  const rawByteLength = rawBytes.length
  const sha256Hex = bytesToHex(sha256(rawBytes))
  const safeFragmentSize = Math.max(
    FRAGMENT_SIZE_FLOOR,
    Math.min(fragmentSize, QR_BENCHMARK_FRAGMENT_MAX)
  )

  if (protocol === 'ur' || protocol === 'ur-deflate') {
    let wireText = payload
    let compressedByteLength: number | null = null

    if (protocol === 'ur-deflate') {
      const envelope = encodeUrDeflateEnvelope(payload)
      if (envelope.encodedText.length < payload.length) {
        wireText = envelope.encodedText
        compressedByteLength = envelope.compressedByteLength
      }
    }

    const emitter: URFragmentEmitter = createURBytesEncoder(
      wireText,
      safeFragmentSize
    )
    const firstFrame = emitter.nextPart()
    let servedFirst = false

    return {
      compressedByteLength,
      estimatedFrameChars: firstFrame.length,
      isMultiPart: !emitter.isSinglePart,
      nextFrame() {
        if (!servedFirst) {
          servedFirst = true
          return firstFrame
        }
        if (emitter.isSinglePart) {
          return firstFrame
        }
        return emitter.nextPart()
      },
      protocol,
      rawByteLength,
      sha256Hex,
      totalLinearParts: emitter.totalPartCount
    }
  }

  if (protocol === 'bbqr') {
    const chunks = createBBQRChunks(
      rawBytes,
      BBQRFileTypes.UNICODE,
      safeFragmentSize
    )
    let index = 0
    return {
      compressedByteLength: null,
      estimatedFrameChars: chunks[0]?.length ?? 0,
      isMultiPart: chunks.length > 1,
      nextFrame() {
        const frame = chunks[index % chunks.length]
        index += 1
        return frame
      },
      protocol,
      rawByteLength,
      sha256Hex,
      totalLinearParts: chunks.length
    }
  }

  // RAW `p{i}of{N} <chunk>`, with the header on every part so a payload that
  // itself starts with `p1of2 ` is not read as a part of another transfer.
  const maxRawChunkBytes = Math.min(
    safeFragmentSize,
    QR_MAX_DATA_SIZE - RAW_FRAME_HEADER_RESERVE
  )
  const rawChunks = chunkTextByUtf8Bytes(payload, maxRawChunkBytes)
  const chunks = rawChunks.map(
    (chunk, i) => `p${i + 1}of${rawChunks.length} ${chunk}`
  )
  let index = 0
  return {
    compressedByteLength: null,
    estimatedFrameChars: chunks[0]?.length ?? 0,
    isMultiPart: chunks.length > 1,
    nextFrame() {
      const frame = chunks[index % chunks.length]
      index += 1
      return frame
    },
    protocol,
    rawByteLength,
    sha256Hex,
    totalLinearParts: chunks.length
  }
}

type DetectedFrame =
  | { kind: 'ur'; content: string }
  | { kind: 'bbqr'; content: string; index: number; total: number }
  | { kind: 'raw'; content: string; index: number; total: number }
  | { kind: 'single'; content: string }
  | { kind: 'invalid' }

function classifyFrame(frame: string): DetectedFrame {
  const rawMatch = frame.match(/^p(\d+)of(\d+)\s/i)
  if (rawMatch) {
    const index = Number.parseInt(rawMatch[1], 10) - 1
    const total = Number.parseInt(rawMatch[2], 10)
    if (index < 0 || index >= total) {
      return { kind: 'invalid' }
    }
    return {
      content: frame.slice(rawMatch[0].length),
      index,
      kind: 'raw',
      total
    }
  }

  if (isBBQRFragment(frame)) {
    return {
      content: frame,
      index: Number.parseInt(frame.slice(6, 8), 36),
      kind: 'bbqr',
      total: Number.parseInt(frame.slice(4, 6), 36)
    }
  }

  if (frame.toLowerCase().startsWith('ur:')) {
    return { content: frame, kind: 'ur' }
  }

  return { content: frame, kind: 'single' }
}

/**
 * Stateful streaming receiver for animated QR transfers. Automatically detects
 * UR (plain and zlib-deflated), BBQR, RAW (`pNofM`), and single-frame payloads,
 * tracks live FPS / throughput / fountain parity stats, and computes SHA-256
 * upon completion.
 */
export function createQrStreamReceiver(): QrStreamReceiver {
  let status: QrStreamStatus = 'idle'
  let detectedProtocol: QrTransferProtocol | 'single' | null = null
  let startedAtMs: number | null = null
  let finishedAtMs: number | null = null
  let framesScanned = 0
  let totalParts = 0
  let urDecoder: URStreamDecoder | null = null
  let indexedParts = new Map<number, string>()
  let indexedKind: 'bbqr' | 'raw' | null = null
  let completedResult: QrTransferResult | null = null

  function reset() {
    status = 'idle'
    detectedProtocol = null
    startedAtMs = null
    finishedAtMs = null
    framesScanned = 0
    totalParts = 0
    if (urDecoder) {
      urDecoder.reset()
      urDecoder = null
    }
    indexedParts = new Map()
    indexedKind = null
    completedResult = null
  }

  function buildSnapshot(nowMs = Date.now()): QrStreamSnapshot {
    const endMs = finishedAtMs ?? nowMs
    const elapsedMs =
      startedAtMs !== null ? Math.max(1, endMs - startedAtMs) : 0
    const elapsedSec = elapsedMs / 1000
    const framesPerSecond = elapsedSec > 0 ? framesScanned / elapsedSec : 0

    let progress = 0
    let receivedParts = 0
    let uniqueParts = 0
    let fountainPartsReceived = 0
    let scannedIndices: number[] = []

    if (status === 'complete') {
      progress = 1
      uniqueParts = completedResult?.uniqueParts ?? totalParts
      fountainPartsReceived = completedResult?.fountainPartsReceived ?? 0
      receivedParts = uniqueParts + fountainPartsReceived
      scannedIndices = [...indexedParts.keys()].toSorted((a, b) => a - b)
    } else if (urDecoder) {
      progress = urDecoder.progress()
      receivedParts = urDecoder.receivedPartCount()
      uniqueParts = urDecoder.linearPartCount()
      fountainPartsReceived = urDecoder.fountainPartCount()
      totalParts = urDecoder.expectedPartCount()
    } else if (indexedKind) {
      uniqueParts = indexedParts.size
      receivedParts = indexedParts.size
      progress = totalParts > 0 ? Math.min(1, uniqueParts / totalParts) : 0
      scannedIndices = [...indexedParts.keys()].toSorted((a, b) => a - b)
    }

    const bytesPerSecond =
      completedResult && elapsedSec > 0
        ? completedResult.rawByteLength / elapsedSec
        : 0

    return {
      bytesPerSecond,
      detectedProtocol,
      elapsedMs,
      fountainPartsReceived,
      framesPerSecond,
      framesScanned,
      progress,
      receivedParts,
      scannedIndices,
      status,
      totalParts,
      uniqueParts
    }
  }

  function finalize(
    payload: string,
    protocol: QrTransferProtocol | 'single',
    nowMs: number,
    compressedByteLength: number | null,
    uniqueParts: number,
    fountainPartsReceived: number
  ) {
    finishedAtMs = nowMs
    const elapsedMs =
      startedAtMs !== null ? Math.max(1, finishedAtMs - startedAtMs) : 1
    const elapsedSec = elapsedMs / 1000
    const rawBytes = utf8ToBytes(payload)
    completedResult = {
      bytesPerSecond: rawBytes.length / elapsedSec,
      compressedByteLength,
      elapsedMs,
      fountainPartsReceived,
      framesPerSecond: framesScanned / elapsedSec,
      framesScanned,
      payload,
      protocol,
      rawByteLength: rawBytes.length,
      sha256Hex: bytesToHex(sha256(rawBytes)),
      totalParts: Math.max(totalParts, 1),
      uniqueParts
    }
    detectedProtocol = protocol
    status = 'complete'
  }

  function feed(frame: string, nowMs = Date.now()): QrStreamSnapshot {
    if (!frame || status === 'complete' || status === 'error') {
      return buildSnapshot(nowMs)
    }

    if (startedAtMs === null) {
      startedAtMs = nowMs
      status = 'scanning'
    }
    framesScanned += 1

    const classified = classifyFrame(frame)

    if (classified.kind === 'invalid') {
      return buildSnapshot(nowMs)
    }

    if (classified.kind === 'ur') {
      if (!urDecoder) {
        urDecoder = createURStreamDecoder()
        indexedKind = null
        indexedParts.clear()
      }
      detectedProtocol = 'ur'
      urDecoder.receivePart(classified.content)
      totalParts = urDecoder.expectedPartCount()

      if (urDecoder.isComplete()) {
        const decoded = urDecoder.resultText() ?? urDecoder.result()
        const transfer = decoded === null ? null : decodeUrTransferText(decoded)
        if (!transfer) {
          status = 'error'
          return buildSnapshot(nowMs)
        }
        finalize(
          transfer.payload,
          transfer.protocol,
          nowMs,
          transfer.compressedByteLength,
          urDecoder.linearPartCount(),
          urDecoder.fountainPartCount()
        )
      }
      return buildSnapshot(nowMs)
    }

    if (classified.kind === 'bbqr' || classified.kind === 'raw') {
      if (urDecoder) {
        urDecoder.reset()
        urDecoder = null
      }
      if (indexedKind !== classified.kind || totalParts !== classified.total) {
        indexedKind = classified.kind
        totalParts = classified.total
        indexedParts = new Map()
      }
      detectedProtocol = classified.kind
      indexedParts.set(classified.index, classified.content)

      if (indexedParts.size === totalParts) {
        const ordered = Array.from(
          { length: totalParts },
          (_, i) => indexedParts.get(i) ?? ''
        )
        if (classified.kind === 'raw') {
          finalize(ordered.join(''), 'raw', nowMs, null, totalParts, 0)
        } else {
          const decodedBytes = decodeBBQRChunks(ordered)
          if (decodedBytes) {
            const text = Buffer.from(decodedBytes).toString('utf8')
            finalize(text, 'bbqr', nowMs, null, totalParts, 0)
          } else {
            status = 'error'
          }
        }
      }
      return buildSnapshot(nowMs)
    }

    // Single unenveloped QR frame
    totalParts = 1
    finalize(classified.content, 'single', nowMs, null, 1, 0)
    return buildSnapshot(nowMs)
  }

  return {
    feed,
    reset,
    result: () => completedResult,
    snapshot: buildSnapshot
  }
}
