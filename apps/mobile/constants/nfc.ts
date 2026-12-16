// Android may report NFC as off until shortly after mount.
export const NFC_AVAILABILITY_RETRY_MS = 400
export const NFC_CANCEL_SWEEP_INTERVAL_MS = 100
export const NFC_CANCEL_SWEEP_ATTEMPTS = 5
export const NFC_PULSE_SIZE = 200
export const NFC_PULSE_DURATION_MS = 1000
export const NFC_DISABLED_MESSAGE_KEY = 'watchonly.read.nfcTurnOnInSettings'

// Satsigner ISO-DEP HCE Transfer Protocol (SS-NFC v1)
// "F0" (proprietary AID prefix) + ASCII("SATSIGN")
export const NFC_SATSIGNER_AID_HEX = 'F05341545349474E'
export const NFC_SATSIGNER_AID_BYTES = [
  0xf0, 0x53, 0x41, 0x54, 0x53, 0x49, 0x47, 0x4e
] as const

// NFC Forum Type 4 Tag NDEF AID for cross-app / iOS compatibility
export const NFC_NDEF_T4T_AID_HEX = 'D2760000850101'

export const NFC_PROTOCOL_MAGIC = [0x53, 0x53, 0x4e, 0x46] as const // "SSNF"
export const NFC_PROTOCOL_VERSION = 1
export const NFC_ENVELOPE_HEADER_BYTES = 44
export const NFC_FLAG_COMPRESSED_DEFLATE = 0x01

// APDU commands for SS-NFC v1
export const NFC_CLA_STANDARD = 0x00
export const NFC_CLA_PROPRIETARY = 0x80
export const NFC_INS_SELECT = 0xa4
export const NFC_INS_READ_CHUNK = 0xb1
export const NFC_INS_ACK_COMPLETE = 0xb2
export const NFC_SW_OK_1 = 0x90
export const NFC_SW_OK_2 = 0x00

// Chunking & transfer bounds
export const NFC_SHORT_APDU_CHUNK_BYTES = 240
export const NFC_EXTENDED_1K_CHUNK_BYTES = 1024
export const NFC_EXTENDED_4K_CHUNK_BYTES = 4096
export const NFC_APDU_OVERHEAD_BYTES = 16
export const NFC_MAX_NDEF_T4T_BYTES = 32_765
export const NFC_MAX_ENVELOPE_BYTES = 2 * 1024 * 1024 // 2 MiB hard safety cap
// Raw payload cap: always fits the envelope even uncompressed, and bounds
// inflate output so a small deflate body cannot expand without limit.
export const NFC_MAX_PAYLOAD_BYTES =
  NFC_MAX_ENVELOPE_BYTES - NFC_ENVELOPE_HEADER_BYTES
export const NFC_ISODEP_TIMEOUT_MS = 5000
export const NFC_MIN_COMPRESS_BYTES = 128

export const NFC_PAYLOAD_KIND_CODE = {
  address: 1,
  backup: 5,
  binary: 6,
  cashu: 7,
  invoice: 2,
  labels: 4,
  psbt: 3,
  text: 0
} as const
