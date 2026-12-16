import {
  buildQrTestPreset,
  matchQrPresetBySha256,
  QR_TEST_PRESET_IDS
} from '@/utils/qrTestPayloads'
import {
  computePayloadSha256,
  createQrEncoderSession,
  createQrStreamReceiver,
  formatQrByteSize
} from '@/utils/qrTransfer'
import type { QrTransferProtocol } from '@/utils/qrTransfer'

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

  it('formats byte sizes cleanly', () => {
    expect(formatQrByteSize(512)).toBe('512 B')
    expect(formatQrByteSize(2048)).toBe('2.0 KB')
    expect(formatQrByteSize(1_572_864)).toBe('1.50 MB')
  })

  it('all presets are deterministic with unique SHA-256 hashes', () => {
    const hashes = new Set(
      QR_TEST_PRESET_IDS.map((id) => buildQrTestPreset(id).sha256Hex)
    )
    expect(hashes.size).toBe(QR_TEST_PRESET_IDS.length)
  })
})
