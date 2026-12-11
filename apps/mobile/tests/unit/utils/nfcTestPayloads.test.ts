import {
  decodeTransferEnvelope,
  encodeTransferEnvelope
} from '@/utils/nfcProtocol'
import {
  buildNfcTestPreset,
  matchPresetBySha256,
  NFC_TEST_PRESET_IDS
} from '@/utils/nfcTestPayloads'

describe('nfcTestPayloads', () => {
  it('generates deterministic presets from Bitcoin address up to 1 MB', () => {
    expect(NFC_TEST_PRESET_IDS).toContain('address')
    expect(NFC_TEST_PRESET_IDS).toContain('cashuSmall')
    expect(NFC_TEST_PRESET_IDS).toContain('cashuLarge')
    expect(NFC_TEST_PRESET_IDS).toContain('psbtLarge')
    expect(NFC_TEST_PRESET_IDS).toContain('labels500')
    expect(NFC_TEST_PRESET_IDS).toContain('stress1mb')

    const address = buildNfcTestPreset('address')
    expect(address.payload.startsWith('bc1q')).toBe(true)
    expect(address.rawByteLength).toBe(42)

    const stress = buildNfcTestPreset('stress1mb')
    expect(stress.rawByteLength).toBeGreaterThan(1_000_000)
    expect(matchPresetBySha256(stress.sha256Hex)).toBe('stress1mb')
  })

  it('generates Cashu V4 single-proof and multi-proof token presets', () => {
    const cashuSmall = buildNfcTestPreset('cashuSmall')
    expect(cashuSmall.payload.startsWith('cashuB')).toBe(true)
    expect(cashuSmall.kind).toBe('cashu')
    expect(cashuSmall.rawByteLength).toBe(320)

    const cashuLarge = buildNfcTestPreset('cashuLarge')
    expect(cashuLarge.payload.startsWith('cashuB')).toBe(true)
    expect(cashuLarge.kind).toBe('cashu')
    expect(cashuLarge.rawByteLength).toBe(12_288)
  })

  it('roundtrips every preset through the SS-NFC v1 envelope with SHA-256 verification', () => {
    for (const id of NFC_TEST_PRESET_IDS) {
      const preset = buildNfcTestPreset(id)
      const encoded = encodeTransferEnvelope(preset.payload, preset.kind)
      const decoded = decodeTransferEnvelope(encoded.envelopeBytes)

      expect(decoded.text).toBe(preset.payload)
      expect(decoded.sha256Hex).toBe(preset.sha256Hex)
      expect(matchPresetBySha256(decoded.sha256Hex)).toBe(id)
    }
  })

  it('compresses BIP-329 labels significantly while keeping encrypted backups intact', () => {
    const labels = buildNfcTestPreset('labels500')
    const encodedLabels = encodeTransferEnvelope(labels.payload, labels.kind)
    expect(encodedLabels.compressed).toBe(true)
    expect(encodedLabels.wireByteLength).toBeLessThan(
      labels.rawByteLength * 0.5
    )

    const backup = buildNfcTestPreset('backupMedium')
    const encodedBackup = encodeTransferEnvelope(backup.payload, backup.kind)
    expect(encodedBackup.rawByteLength).toBeGreaterThan(130_000)
  })
})
