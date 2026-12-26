import { concatBytes, utf8ToBytes } from '@noble/hashes/utils'

import { readBlocks, toAscii, toView } from '@/utils/imageMetadata/bytes'
import { toOrientationOnly } from '@/utils/imageMetadata/orientation'

const RIFF_TYPE = 'RIFF'
const WEBP_FORMAT = 'WEBP'
const TYPE_LENGTH = 4
const SIZE_LENGTH = 4
const DATA_START = TYPE_LENGTH + SIZE_LENGTH
const FRAME_HEADER_LENGTH = 16
const EXIF_CHUNK = 'EXIF'
const EXTENDED_CHUNK = 'VP8X'
const FRAME_CHUNK = 'ANMF'
const PICTURE_CHUNKS = new Set(['ALPH', 'ANIM', 'ICCP', 'VP8 ', 'VP8L'])
const EXIF_FLAG = 0x08
const XMP_FLAG = 0x04

type RiffChunk = NonNullable<ReturnType<typeof readChunk>>

function readChunk(bytes: Uint8Array, start: number) {
  const dataStart = start + DATA_START
  if (dataStart > bytes.length) {
    return null
  }
  const size = toView(bytes).getUint32(start + TYPE_LENGTH, true)
  // Chunks start at even positions.
  const end = dataStart + size + (size % 2)
  if (end > bytes.length) {
    return null
  }
  return {
    bytes: bytes.subarray(start, end),
    data: bytes.subarray(dataStart, dataStart + size),
    end,
    isLast: end === bytes.length,
    type: toAscii(bytes, start, TYPE_LENGTH)
  }
}

function buildChunk(type: string, data: Uint8Array) {
  const size = new Uint8Array(SIZE_LENGTH)
  toView(size).setUint32(0, data.length, true)
  const padding = new Uint8Array(data.length % 2)
  return concatBytes(utf8ToBytes(type), size, data, padding)
}

/** The flags in the first byte announce the chunks that follow. */
function cleanExtendedChunk(chunk: Uint8Array, hasOrientation: boolean) {
  const cleaned = Uint8Array.from(chunk)
  const removedFlags = hasOrientation ? XMP_FLAG : XMP_FLAG + EXIF_FLAG
  // oxlint-disable-next-line no-bitwise -- the flags are single bits of a byte
  cleaned[DATA_START] &= ~removedFlags
  return cleaned
}

function cleanFrame(data: Uint8Array): Uint8Array | null {
  const picture = cleanChunks(data.subarray(FRAME_HEADER_LENGTH))
  return (
    picture &&
    buildChunk(
      FRAME_CHUNK,
      concatBytes(data.subarray(0, FRAME_HEADER_LENGTH), picture)
    )
  )
}

function cleanChunk(
  { bytes, data, type }: RiffChunk,
  orientation: Uint8Array | null
): Uint8Array | null {
  switch (type) {
    case EXTENDED_CHUNK: {
      return cleanExtendedChunk(bytes, orientation !== null)
    }
    case FRAME_CHUNK: {
      return cleanFrame(data)
    }
    case EXIF_CHUNK: {
      return orientation
        ? buildChunk(EXIF_CHUNK, orientation)
        : new Uint8Array()
    }
    default: {
      return PICTURE_CHUNKS.has(type) ? bytes : new Uint8Array()
    }
  }
}

function cleanChunks(bytes: Uint8Array): Uint8Array | null {
  const chunks = readBlocks(0, (start) => readChunk(bytes, start))
  if (!chunks) {
    return null
  }
  const exif = chunks.find(({ type }) => type === EXIF_CHUNK)
  const orientation = exif ? toOrientationOnly(exif.data) : null
  const cleaned: Uint8Array[] = []
  for (const chunk of chunks) {
    const cleanedChunk = cleanChunk(chunk, orientation)
    if (!cleanedChunk) {
      return null
    }
    cleaned.push(cleanedChunk)
  }
  return concatBytes(...cleaned)
}

function stripWebp(bytes: Uint8Array): Uint8Array | null {
  const file = readChunk(bytes, 0)
  const picture = file && cleanChunks(file.data.subarray(WEBP_FORMAT.length))
  return (
    picture &&
    buildChunk(RIFF_TYPE, concatBytes(utf8ToBytes(WEBP_FORMAT), picture))
  )
}

function isWebp(bytes: Uint8Array) {
  return (
    toAscii(bytes, 0, TYPE_LENGTH) === RIFF_TYPE &&
    toAscii(bytes, DATA_START, WEBP_FORMAT.length) === WEBP_FORMAT
  )
}

export { isWebp, stripWebp }
