// Encoding formats offered when exporting data as (animated) QR codes.
export enum QRDisplayMode {
  RAW = 'RAW',
  UR = 'UR',
  BBQR = 'BBQR'
}

// Largest payload (chars/bytes) a single QR can hold before we must chunk it.
export const QR_MAX_DATA_SIZE = 1500
// Characters shown in the on-screen QR text preview before truncating.
export const QR_VALUE_PREVIEW_LENGTH = 100

// QR "density" scale exposed to the user. Max = single static (unchunked) QR.
export const QR_COMPLEXITY_MIN = 1
export const QR_COMPLEXITY_MAX = 12
export const QR_COMPLEXITY_DEFAULT = 8

// Animation speed scale for cycling multi-part QR frames.
export const ANIMATION_SPEED_MIN = 1
export const ANIMATION_SPEED_MAX = 12
export const ANIMATION_SPEED_DEFAULT = 8
export const ANIMATION_INTERVAL_MAX_MS = 2000 // slowest cycle (speed = min)
export const ANIMATION_INTERVAL_MIN_MS = 80 // fastest cycle (speed = max, 12.5 FPS)
export const ANIMATION_INTERVAL_FLOOR_MS = 50 // hard per-frame lower bound (20 FPS)

// QR error correction levels. Animated frames rely on fountain parity /
// per-frame re-reads rather than heavy on-symbol ECC, so Level L maximizes
// module size and camera legibility on high-density frames.
export const ANIMATED_QR_DEFAULT_ECL = 'L' as const
export const STATIC_QR_DEFAULT_ECL = 'H' as const

// Chunk/fragment sizing for the three export encodings.
export const RAW_CHUNK_BASE_SIZE = 100
export const RAW_CHUNK_MAX_MULTIPLIER = 12
export const BBQR_CHUNK_BASE_SIZE = 60
export const BBQR_CHUNK_MIN_SIZE = 100
export const BBQR_SINGLE_CHUNK_MULTIPLIER = 10
export const UR_FRAGMENT_BASE_SIZE = 35
export const UR_FRAGMENT_MIN_SIZE = 50
export const QR_ENCODING_OVERHEAD = 1.5 // BBQR/UR add ~50% over the raw payload
export const QR_VALUE_NO_DATA = 'NO_DATA'
export const QR_VALUE_TOO_LARGE = 'DATA_TOO_LARGE_FOR_QR'

// BBQR protocol cap is 36^2 - 1 = 1295 parts (two base36 digits).
export const BBQR_PROTOCOL_MAX_PARTS = 1295

// Diagnostic/benchmark protocol options.
export const QR_BENCHMARK_FPS_MIN = 1
export const QR_BENCHMARK_FPS_MAX = 20
export const QR_BENCHMARK_FPS_DEFAULT = 8
export const QR_BENCHMARK_FRAGMENT_MIN = 60
export const QR_BENCHMARK_FRAGMENT_MAX = 1200
export const QR_BENCHMARK_FRAGMENT_DEFAULT = 250
// Largest payload a UR + zlib test transfer may inflate to.
export const QR_TRANSFER_MAX_INFLATED_BYTES = 2 * 1024 * 1024
