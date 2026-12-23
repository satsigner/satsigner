import { concatBytes, utf8ToBytes } from '@noble/hashes/utils'

import { readBlocks, toAscii, toView } from '@/utils/imageMetadata/bytes'
import { toOrientationOnly } from '@/utils/imageMetadata/orientation'

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const SIZE_LENGTH = 4
const TYPE_LENGTH = 4
const CHECKSUM_LENGTH = 4
const DATA_START = SIZE_LENGTH + TYPE_LENGTH
const EXIF_CHUNK = 'eXIf'
const LAST_CHUNK = 'IEND'
const PICTURE_CHUNKS = new Set([
  'IHDR',
  'PLTE',
  'IDAT',
  LAST_CHUNK,
  // Transparency, colors and pixel size
  'bKGD',
  'cHRM',
  'cICP',
  'cLLI',
  'gAMA',
  'iCCP',
  'mDCV',
  'pHYs',
  'sBIT',
  'sRGB',
  'tRNS',
  // Animation
  'acTL',
  'fcTL',
  'fdAT'
])

const BITS_PER_BYTE = 8
const CRC32_POLYNOMIAL = 0xed_b8_83_20
const CRC32_START = -1

type PngChunk = NonNullable<ReturnType<typeof readChunk>>

/* oxlint-disable no-bitwise -- a CRC is defined on single bits */
function shiftBits(crc: number, count: number): number {
  if (count === 0) {
    return crc
  }
  const shifted = crc >>> 1
  return shiftBits(crc & 1 ? shifted ^ CRC32_POLYNOMIAL : shifted, count - 1)
}

function crc32(bytes: Uint8Array): number {
  let crc = CRC32_START
  for (const byte of bytes) {
    crc = shiftBits(crc ^ byte, BITS_PER_BYTE)
  }
  return ~crc
}
/* oxlint-enable no-bitwise */

function readChunk(bytes: Uint8Array, start: number) {
  if (start + DATA_START + CHECKSUM_LENGTH > bytes.length) {
    return null
  }
  const dataEnd = start + DATA_START + toView(bytes).getUint32(start)
  const end = dataEnd + CHECKSUM_LENGTH
  if (end > bytes.length) {
    return null
  }
  const type = toAscii(bytes, start + SIZE_LENGTH, TYPE_LENGTH)
  return {
    bytes: bytes.subarray(start, end),
    data: bytes.subarray(start + DATA_START, dataEnd),
    end,
    isLast: type === LAST_CHUNK,
    type
  }
}

function buildChunk(type: string, data: Uint8Array) {
  const typeAndData = concatBytes(utf8ToBytes(type), data)
  const size = new Uint8Array(SIZE_LENGTH)
  toView(size).setUint32(0, data.length)
  const checksum = new Uint8Array(CHECKSUM_LENGTH)
  toView(checksum).setInt32(0, crc32(typeAndData))
  return concatBytes(size, typeAndData, checksum)
}

function cleanChunk({ bytes, data, type }: PngChunk): Uint8Array[] {
  if (type === EXIF_CHUNK) {
    const orientation = toOrientationOnly(data)
    return orientation ? [buildChunk(EXIF_CHUNK, orientation)] : []
  }
  return PICTURE_CHUNKS.has(type) ? [bytes] : []
}

function stripPng(bytes: Uint8Array): Uint8Array | null {
  const chunks = readBlocks(PNG_SIGNATURE.length, (start) =>
    readChunk(bytes, start)
  )
  return (
    chunks &&
    concatBytes(
      bytes.subarray(0, PNG_SIGNATURE.length),
      ...chunks.flatMap(cleanChunk)
    )
  )
}

export { PNG_SIGNATURE, stripPng }
