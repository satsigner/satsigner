import { deflate } from 'pako'

import { QR_TRANSFER_MAX_INFLATED_BYTES } from '@/constants/qr'
import {
  buildQrTestPreset,
  matchQrPresetBySha256,
  QR_TEST_PRESET_IDS
} from '@/utils/qrTestPayloads'
import {
  computePayloadSha256,
  createQrEncoderSession,
  createQrStreamReceiver
} from '@/utils/qrTransfer'
import type { QrTransferProtocol } from '@/utils/qrTransfer'
import { getURBytesFragments } from '@/utils/ur'

describe('qrTransfer encoder & stream receiver', () => {
  const protocols: QrTransferProtocol[] = ['ur', 'ur-deflate', 'bbqr', 'raw']

  it.each(protocols)(
    'roundtrips a large PSBT payload cleanly over %s',
    (protocol) => {
      const preset = buildQrTestPreset('psbtLarge')
      const encoder = createQrEncoderSession(preset.payload, protocol, 300)
      const receiver = createQrStreamReceiver()

      expect(encoder.rawByteLength).toBe(preset.rawByteLength)
      expect(encoder.sha256Hex).toBe(preset.sha256Hex)
      expect(encoder.isMultiPart).toBe(true)

      let timeMs = 1_000_000
      let safety = 0
      while (!receiver.result() && safety < encoder.totalLinearParts * 3 + 20) {
        receiver.feed(encoder.nextFrame(), timeMs)
        timeMs += 100
        safety += 1
      }

      const result = receiver.result()
      expect(result).not.toBeNull()
      expect(result?.payload).toBe(preset.payload)
      expect(result?.sha256Hex).toBe(preset.sha256Hex)
      expect(matchQrPresetBySha256(result?.sha256Hex ?? null)).toBe('psbtLarge')
      expect(result?.bytesPerSecond).toBeGreaterThan(0)
    }
  )

  it('recovers dropped frames using UR fountain parity without looping back', () => {
    const preset = buildQrTestPreset('cashuLarge')
    const encoder = createQrEncoderSession(preset.payload, 'ur', 250)
    const receiver = createQrStreamReceiver()

    let timeMs = 5_000_000
    // Drop every 3rd linear frame; fountain parity parts after N must recover them.
    for (let i = 0; i < encoder.totalLinearParts * 3; i += 1) {
      const frame = encoder.nextFrame()
      if (i < encoder.totalLinearParts && i % 3 === 1) {
        continue
      }
      receiver.feed(frame, timeMs)
      timeMs += 80
      if (receiver.result()) {
        break
      }
    }

    const result = receiver.result()
    expect(result).not.toBeNull()
    expect(result?.payload).toBe(preset.payload)
    expect(result?.sha256Hex).toBe(preset.sha256Hex)
    expect(result?.fountainPartsReceived).toBeGreaterThan(0)
    expect(result?.uniqueParts).toBeLessThan(encoder.totalLinearParts)
    expect(receiver.snapshot(timeMs).receivedParts).toBe(
      (result?.uniqueParts ?? 0) + (result?.fountainPartsReceived ?? 0)
    )
  })

  it('compresses BIP-329 labels significantly with ur-deflate', () => {
    const preset = buildQrTestPreset('labels250')
    const plainEncoder = createQrEncoderSession(preset.payload, 'ur', 300)
    const deflateEncoder = createQrEncoderSession(
      preset.payload,
      'ur-deflate',
      300
    )

    expect(deflateEncoder.compressedByteLength).not.toBeNull()
    expect(deflateEncoder.totalLinearParts).toBeLessThan(
      plainEncoder.totalLinearParts
    )

    const receiver = createQrStreamReceiver()
    let timeMs = 2_000_000
    for (let i = 0; i < deflateEncoder.totalLinearParts + 10; i += 1) {
      receiver.feed(deflateEncoder.nextFrame(), timeMs)
      timeMs += 100
      if (receiver.result()) {
        break
      }
    }

    const result = receiver.result()
    expect(result?.protocol).toBe('ur-deflate')
    expect(result?.payload).toBe(preset.payload)
    expect(result?.sha256Hex).toBe(preset.sha256Hex)
  })

  it('handles 256 KB stress payload with BBQR (> 50 parts)', () => {
    const preset = buildQrTestPreset('stress256kb')
    const encoder = createQrEncoderSession(preset.payload, 'bbqr', 500)
    expect(encoder.totalLinearParts).toBeGreaterThan(50)

    const receiver = createQrStreamReceiver()
    let timeMs = 3_000_000
    for (let i = 0; i < encoder.totalLinearParts; i += 1) {
      receiver.feed(encoder.nextFrame(), timeMs)
      timeMs += 80
    }

    const result = receiver.result()
    expect(result).not.toBeNull()
    expect(result?.sha256Hex).toBe(preset.sha256Hex)
    expect(result?.rawByteLength).toBe(preset.rawByteLength)
  })

  it('reports an error for a UR + zlib payload that does not inflate', () => {
    const receiver = createQrStreamReceiver()
    const [frame] = getURBytesFragments('SSZ1:bm90IHpsaWI=', 300)

    expect(() => receiver.feed(frame, 1000)).not.toThrow()
    expect(receiver.snapshot(1000).status).toBe('error')
    expect(receiver.result()).toBeNull()
  })

  it('stops inflating a UR + zlib payload past the size cap', () => {
    const bomb = deflate(new Uint8Array(QR_TRANSFER_MAX_INFLATED_BYTES + 1))
    const envelope = `SSZ1:${Buffer.from(bomb).toString('base64')}`
    const receiver = createQrStreamReceiver()

    for (const frame of getURBytesFragments(envelope, 300)) {
      receiver.feed(frame, 1000)
    }

    expect(receiver.snapshot(1000).status).toBe('error')
    expect(receiver.result()).toBeNull()
  })

  it('stays in error until reset', () => {
    const receiver = createQrStreamReceiver()
    const [badFrame] = getURBytesFragments('SSZ1:bm90IHpsaWI=', 300)

    receiver.feed(badFrame, 1000)
    receiver.feed('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh', 1100)

    expect(receiver.snapshot(1100).status).toBe('error')
    receiver.reset()
    expect(
      receiver.feed('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh', 1200).status
    ).toBe('complete')
  })

  it('delivers a UR text payload exactly as sent', () => {
    const payload = `{"memo":"café","token":"cashuB${'x'.repeat(300)}"}\n`
    const encoder = createQrEncoderSession(payload, 'ur', 100)
    const receiver = createQrStreamReceiver()

    for (const _ of Array.from({ length: encoder.totalLinearParts })) {
      receiver.feed(encoder.nextFrame(), 1000)
    }

    expect(encoder.totalLinearParts).toBeGreaterThan(1)
    expect(receiver.result()?.payload).toBe(payload)
  })

  it('keeps emoji whole across RAW chunk boundaries', () => {
    const payload = `a${'🔑'.repeat(200)}`
    const encoder = createQrEncoderSession(payload, 'raw', 60)
    const receiver = createQrStreamReceiver()

    for (const _ of Array.from({ length: encoder.totalLinearParts })) {
      receiver.feed(encoder.nextFrame(), 1000)
    }

    expect(encoder.totalLinearParts).toBeGreaterThan(1)
    expect(receiver.result()?.payload).toBe(payload)
  })

  it('keeps each RAW chunk within the fragment size in UTF-8 bytes', () => {
    const fragmentSize = 100
    const payload = '🔑'.repeat(100)
    const encoder = createQrEncoderSession(payload, 'raw', fragmentSize)
    const receiver = createQrStreamReceiver()

    for (const _ of Array.from({ length: encoder.totalLinearParts })) {
      const frame = encoder.nextFrame()
      const chunk = frame.slice(frame.indexOf(' ') + 1)
      expect(Buffer.byteLength(chunk, 'utf8')).toBeLessThanOrEqual(fragmentSize)
      receiver.feed(frame, 1000)
    }

    expect(encoder.totalLinearParts).toBe(4)
    expect(receiver.result()?.payload).toBe(payload)
  })

  it('sends a single-part RAW payload that looks like a RAW header', () => {
    const payload = 'p1of2 hello'
    const encoder = createQrEncoderSession(payload, 'raw', 300)
    const receiver = createQrStreamReceiver()

    receiver.feed(encoder.nextFrame(), 1000)

    expect(encoder.isMultiPart).toBe(false)
    expect(receiver.result()?.payload).toBe(payload)
    expect(receiver.result()?.protocol).toBe('raw')
  })

  it('ignores RAW parts outside their part count', () => {
    const receiver = createQrStreamReceiver()

    receiver.feed('p1of2 hello', 1000)
    receiver.feed('p5of2 world', 1100)
    receiver.feed('p0of2 world', 1200)
    expect(receiver.result()).toBeNull()

    receiver.feed('p2of2 world', 1300)
    expect(receiver.result()?.payload).toBe('helloworld')
  })

  it('handles single static QR payloads immediately', () => {
    const preset = buildQrTestPreset('address')
    const receiver = createQrStreamReceiver()
    const snap = receiver.feed(preset.payload, 1000)
    expect(snap.status).toBe('complete')
    expect(receiver.result()?.payload).toBe(preset.payload)
    expect(receiver.result()?.sha256Hex).toBe(
      computePayloadSha256(preset.payload)
    )
  })

  it('all presets are deterministic with unique SHA-256 hashes', () => {
    const hashes = new Set(
      QR_TEST_PRESET_IDS.map((id) => buildQrTestPreset(id).sha256Hex)
    )
    expect(hashes.size).toBe(QR_TEST_PRESET_IDS.length)
  })
})
