import { concatBytes } from '@noble/hashes/utils'

import { readBlocks, toAscii } from '@/utils/imageMetadata/bytes'

const GIF_SIGNATURE = 'GIF8'
const SCREEN_FLAGS = 10
const SCREEN_END = 13
const BLOCK = { EXTENSION: 0x21, IMAGE: 0x2c, TRAILER: 0x3b } as const
const EXTENSION = { APPLICATION: 0xff, GRAPHIC_CONTROL: 0xf9 } as const
const EXTENSION_HEADER_LENGTH = 2
const APPLICATION_NAME_START = EXTENSION_HEADER_LENGTH + 1
const APPLICATION_NAME_LENGTH = 11
const LOOP_APPLICATIONS = new Set(['ANIMEXTS1.0', 'NETSCAPE2.0'])
const IMAGE_FLAGS = 9
const IMAGE_HEADER_LENGTH = 10
const CODE_SIZE_LENGTH = 1

const HAS_COLOR_TABLE_FLAG = 0x80
const COLOR_TABLE_SIZES = 8
const BYTES_PER_COLOR = 3

function getColorTableLength(flags: number) {
  return flags >= HAS_COLOR_TABLE_FLAG
    ? BYTES_PER_COLOR * 2 ** ((flags % COLOR_TABLE_SIZES) + 1)
    : 0
}

/** Data comes in parts that start with their length, up to an empty one. */
function findDataEnd(bytes: Uint8Array, start: number) {
  const parts = readBlocks(start, (partStart) => {
    const length = bytes[partStart]
    return length === undefined
      ? null
      : { end: partStart + 1 + length, isLast: length === 0 }
  })
  return parts?.at(-1)?.end
}

function isPictureExtension(bytes: Uint8Array, start: number) {
  const name = toAscii(
    bytes,
    start + APPLICATION_NAME_START,
    APPLICATION_NAME_LENGTH
  )
  switch (bytes[start + 1]) {
    case EXTENSION.GRAPHIC_CONTROL: {
      return true
    }
    case EXTENSION.APPLICATION: {
      return LOOP_APPLICATIONS.has(name)
    }
    default: {
      return false
    }
  }
}

function findBlockEnd(bytes: Uint8Array, start: number) {
  switch (bytes[start]) {
    case BLOCK.TRAILER: {
      return start + 1
    }
    case BLOCK.EXTENSION: {
      return findDataEnd(bytes, start + EXTENSION_HEADER_LENGTH)
    }
    case BLOCK.IMAGE: {
      return findDataEnd(
        bytes,
        start +
          IMAGE_HEADER_LENGTH +
          getColorTableLength(bytes[start + IMAGE_FLAGS]) +
          CODE_SIZE_LENGTH
      )
    }
    default: {
      return undefined
    }
  }
}

function readBlock(bytes: Uint8Array, start: number) {
  const end = findBlockEnd(bytes, start)
  if (end === undefined) {
    return null
  }
  return {
    bytes: bytes.subarray(start, end),
    end,
    isLast: bytes[start] === BLOCK.TRAILER,
    isPicture:
      bytes[start] !== BLOCK.EXTENSION || isPictureExtension(bytes, start)
  }
}

function stripGif(bytes: Uint8Array): Uint8Array | null {
  const headerEnd = SCREEN_END + getColorTableLength(bytes[SCREEN_FLAGS])
  const blocks = readBlocks(headerEnd, (start) => readBlock(bytes, start))
  return (
    blocks &&
    concatBytes(
      bytes.subarray(0, headerEnd),
      ...blocks.filter(({ isPicture }) => isPicture).map((block) => block.bytes)
    )
  )
}

export { GIF_SIGNATURE, stripGif }
