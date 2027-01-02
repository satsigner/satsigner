import { hex as hexCodec } from '@scure/base'

/** Convert a hex string to a byte array. */
export function hexToBytes(hex: string): Uint8Array {
  return hexCodec.decode(hex)
}
