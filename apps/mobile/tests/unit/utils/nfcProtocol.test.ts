import { sha256 } from '@noble/hashes/sha2'
import { deflate } from 'pako'

import {
  NFC_ENVELOPE_HEADER_BYTES,
  NFC_EXTENDED_1K_CHUNK_BYTES,
  NFC_EXTENDED_4K_CHUNK_BYTES,
  NFC_FLAG_COMPRESSED_DEFLATE,
  NFC_MAX_PAYLOAD_BYTES,
  NFC_PROTOCOL_MAGIC,
  NFC_PROTOCOL_VERSION,
  NFC_SHORT_APDU_CHUNK_BYTES
} from '@/constants/nfc'
import type { NfcTransferProgress } from '@/types/models/Nfc'
import {
  buildAckCompleteApdu,
  buildReadChunkApdu,
  buildSelectSatsignerAidApdu,
  computeThroughputBytesPerSec,
  decodeTransferEnvelope,
  encodeTransferEnvelope,
  exceedsNfcPayloadLimit,
  formatApduStatusWord,
  formatByteSize,
  getTransferProgressPercent,
  isApduSuccess,
  NfcIntegrityError,
  NfcProtocolError,
  parseSelectSatsignerResponse,
  resolveChunkSize,
  stripApduStatus
} from '@/utils/nfcProtocol'

function buildCompressedEnvelope(
  declaredLength: number,
  body: Uint8Array,
  digest: Uint8Array = new Uint8Array(32)
): Uint8Array {
  const envelope = new Uint8Array(NFC_ENVELOPE_HEADER_BYTES + body.length)
  envelope.set(NFC_PROTOCOL_MAGIC, 0)
  envelope[4] = NFC_PROTOCOL_VERSION
  envelope[5] = NFC_FLAG_COMPRESSED_DEFLATE
  new DataView(envelope.buffer).setUint32(8, declaredLength)
  envelope.set(digest, 12)
  envelope.set(body, NFC_ENVELOPE_HEADER_BYTES)
  return envelope
}

describe('nfcProtocol envelope encode/decode', () => {
  it('roundtrips a small Bitcoin address without compression', () => {
    const address = 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'
    const encoded = encodeTransferEnvelope(address, 'address')

    expect(encoded.compressed).toBe(false)
    expect(encoded.rawByteLength).toBe(address.length)
    expect(encoded.wireByteLength).toBe(address.length + 44)

    const decoded = decodeTransferEnvelope(encoded.envelopeBytes)
    expect(decoded.text).toBe(address)
    expect(decoded.kind).toBe('address')
    expect(decoded.compressed).toBe(false)
    expect(decoded.sha256Hex).toBe(encoded.sha256Hex)
  })

  it('compresses repetitive BIP-329 labels and verifies SHA-256 on decode', () => {
    const labels = Array.from(
      { length: 200 },
      (_, idx) =>
        `{"type":"tx","ref":"${String(idx).padStart(64, 'a')}","label":"Coffee #${idx}"}`
    ).join('\n')

    const encoded = encodeTransferEnvelope(labels, 'labels')
    expect(encoded.compressed).toBe(true)
    expect(encoded.wireByteLength).toBeLessThan(encoded.rawByteLength / 3)

    const decoded = decodeTransferEnvelope(encoded.envelopeBytes)
    expect(decoded.text).toBe(labels)
    expect(decoded.kind).toBe('labels')
    expect(decoded.compressed).toBe(true)
    expect(decoded.rawByteLength).toBe(encoded.rawByteLength)
  })

  it('respects compress=false option', () => {
    const repeated = 'A'.repeat(2000)
    const encoded = encodeTransferEnvelope(repeated, 'text', {
      compress: false
    })
    expect(encoded.compressed).toBe(false)

    const decoded = decodeTransferEnvelope(encoded.envelopeBytes)
    expect(decoded.text).toBe(repeated)
    expect(decoded.compressed).toBe(false)
  })

  it('throws NfcIntegrityError when payload bytes are corrupted', () => {
    const encoded = encodeTransferEnvelope(
      'bitcoin:bc1qtest?amount=1',
      'address',
      {
        compress: false
      }
    )
    const corrupted = new Uint8Array(encoded.envelopeBytes)
    corrupted[corrupted.length - 1] ^= 0xff

    expect(() => decodeTransferEnvelope(corrupted)).toThrow(NfcIntegrityError)
  })

  it('throws NfcProtocolError on invalid magic or truncated envelope', () => {
    expect(() => decodeTransferEnvelope(new Uint8Array(10))).toThrow(
      NfcProtocolError
    )
    const badMagic = new Uint8Array(50)
    expect(() => decodeTransferEnvelope(badMagic)).toThrow(NfcProtocolError)
  })

  it('stops inflating once output passes the declared length', () => {
    const bomb = deflate(new Uint8Array(4 * 1024 * 1024))
    const envelope = buildCompressedEnvelope(16, bomb)

    expect(() => decodeTransferEnvelope(envelope)).toThrow(
      'exceeds declared length'
    )
  })

  it('rejects a compressed stream that ends before its trailer', () => {
    const raw = new Uint8Array(65_536)
    const truncated = deflate(raw).slice(0, -1)
    const envelope = buildCompressedEnvelope(raw.length, truncated, sha256(raw))

    expect(() => decodeTransferEnvelope(envelope)).toThrow(
      'compressed stream ended early'
    )
  })

  it('rejects a compressed body that is not a zlib stream', () => {
    const envelope = buildCompressedEnvelope(16, Uint8Array.of(0, 0, 0, 0))

    expect(() => decodeTransferEnvelope(envelope)).toThrow(
      'Failed to inflate NFC payload'
    )
  })

  it('rejects a declared length above the payload limit', () => {
    const body = deflate(new Uint8Array(8))
    const envelope = buildCompressedEnvelope(NFC_MAX_PAYLOAD_BYTES + 1, body)

    expect(() => decodeTransferEnvelope(envelope)).toThrow(NfcProtocolError)
  })

  it('encodes a payload at the limit even without compression', () => {
    const atLimit = new Uint8Array(NFC_MAX_PAYLOAD_BYTES)

    expect(() =>
      encodeTransferEnvelope(atLimit, 'binary', { compress: false })
    ).not.toThrow()
  })

  it('measures the payload limit in UTF-8 bytes', () => {
    const twoByteChar = 'é'
    const charsAtLimit = NFC_MAX_PAYLOAD_BYTES / 2

    expect(exceedsNfcPayloadLimit(twoByteChar.repeat(charsAtLimit))).toBe(false)
    expect(exceedsNfcPayloadLimit(twoByteChar.repeat(charsAtLimit + 1))).toBe(
      true
    )
  })

  it('refuses to encode a payload above the payload limit', () => {
    const oversized = new Uint8Array(NFC_MAX_PAYLOAD_BYTES + 1)

    expect(() => encodeTransferEnvelope(oversized, 'binary')).toThrow(
      NfcProtocolError
    )
  })
})

describe('nfcProtocol APDU helpers', () => {
  it('builds SELECT AID, READ_CHUNK, and ACK_COMPLETE APDUs', () => {
    const selectApdu = buildSelectSatsignerAidApdu()
    expect(selectApdu.slice(0, 5)).toStrictEqual([0x00, 0xa4, 0x04, 0x00, 0x08])
    expect(selectApdu.slice(5, 13)).toStrictEqual([
      0xf0, 0x53, 0x41, 0x54, 0x53, 0x49, 0x47, 0x4e
    ])

    const readApdu = buildReadChunkApdu(0x00_01_02_03, 1024)
    expect(readApdu).toStrictEqual([
      0x80, 0xb1, 0x00, 0x00, 0x06, 0x00, 0x01, 0x02, 0x03, 0x04, 0x00
    ])

    expect(buildAckCompleteApdu()).toStrictEqual([0x80, 0xb2, 0x00, 0x00])
  })

  it('parses a valid SELECT response and rejects error status words', () => {
    const valid = [
      0x01, // version
      0x00, // flags
      0x00,
      0x01,
      0x00,
      0x00, // 65536 bytes
      0x00,
      0xf0, // 240 chunk hint
      0xde,
      0xad,
      0xbe,
      0xef, // transferIdHash
      0x90,
      0x00
    ]
    expect(isApduSuccess(valid)).toBe(true)
    expect(stripApduStatus(valid)).toHaveLength(12)
    expect(parseSelectSatsignerResponse(valid)).toStrictEqual({
      flags: 0,
      maxChunkHint: 240,
      totalLength: 65_536,
      transferIdHash: 0xde_ad_be_ef,
      version: 1
    })

    const notFound = [0x6a, 0x82]
    expect(isApduSuccess(notFound)).toBe(false)
    expect(formatApduStatusWord(notFound)).toBe('6A82')
    expect(parseSelectSatsignerResponse(notFound)).toBeNull()
  })

  it('resolves chunk sizes according to hardware limit and mode', () => {
    expect(resolveChunkSize(261, 'auto')).toBe(NFC_SHORT_APDU_CHUNK_BYTES)
    expect(resolveChunkSize(65_279, 'auto')).toBe(NFC_EXTENDED_1K_CHUNK_BYTES)
    expect(resolveChunkSize(65_279, 'short')).toBe(NFC_SHORT_APDU_CHUNK_BYTES)
    expect(resolveChunkSize(65_279, 'extended4k')).toBe(
      NFC_EXTENDED_4K_CHUNK_BYTES
    )
    expect(resolveChunkSize(null, 'auto')).toBe(NFC_SHORT_APDU_CHUNK_BYTES)
  })

  it('formats sizes and throughput', () => {
    expect(formatByteSize(42)).toBe('42 B')
    expect(formatByteSize(1536)).toBe('1.5 KB')
    expect(formatByteSize(1_048_576)).toBe('1.00 MB')
    expect(computeThroughputBytesPerSec(10_000, 500)).toBe(20_000)
    expect(computeThroughputBytesPerSec(10_000, 0)).toBe(0)
  })

  it('computes transfer progress as a clamped percentage', () => {
    const progress: NfcTransferProgress = {
      bytesTransferred: 512,
      chunkIndex: 2,
      chunkSize: 256,
      elapsedMs: 40,
      protocol: 'satsigner-hce',
      totalBytes: 2048
    }

    expect(getTransferProgressPercent(null)).toBe(0)
    expect(getTransferProgressPercent({ ...progress, totalBytes: 0 })).toBe(0)
    expect(getTransferProgressPercent(progress)).toBe(25)
    expect(
      getTransferProgressPercent({ ...progress, bytesTransferred: 4096 })
    ).toBe(100)
  })
})
