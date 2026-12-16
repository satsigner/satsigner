import type { SweepScriptType } from '@/types/models/WifSweep'

export const MIN_SWEEP_FEE_RATE = 1
// Starting fee rate when the next-block fee estimate is not known yet.
export const SWEEP_FALLBACK_FEE_RATE = 2

// Version, locktime, input and output counts, and the segwit marker and flag.
export const SWEEP_TX_BASE_VBYTES = 10.5
// Typical input sizes, assuming a 72-byte signature and a compressed key.
export const SWEEP_INPUT_VBYTES: Record<SweepScriptType, number> = {
  P2PKH: 148,
  'P2SH-P2WPKH': 91,
  P2TR: 58,
  P2WPKH: 68
}
// The scriptSig of an uncompressed key carries its 65-byte public key.
export const SWEEP_UNCOMPRESSED_P2PKH_INPUT_VBYTES = 180
// Once any input has a witness, every legacy input serializes an empty one.
export const SWEEP_EMPTY_WITNESS_VBYTES = 0.25
// Value[8] and script length[1], followed by the output script itself.
export const SWEEP_OUTPUT_OVERHEAD_VBYTES = 9
// Used when the destination script is unknown: the largest standard output,
// a P2TR or P2WSH one.
export const SWEEP_DEFAULT_OUTPUT_VBYTES = 43
