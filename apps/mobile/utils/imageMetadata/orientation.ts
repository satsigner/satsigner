import { Buffer } from 'buffer'

import { toAscii, toView } from '@/utils/imageMetadata/bytes'

const EXIF_HEADER = 'Exif\0\0'
const LITTLE_ENDIAN = 'II'
const FIRST_DIRECTORY_POINTER = 4
const HEADER_LENGTH = 8
const ENTRY_COUNT_LENGTH = 2
const ENTRY_LENGTH = 12
const ENTRY_VALUE = 8
const TAG_ORIENTATION = 0x01_12
const ORIENTATION_UPRIGHT = 1
const ORIENTATION_MAX = 8

function isTurned(orientation: number) {
  return orientation > ORIENTATION_UPRIGHT && orientation <= ORIENTATION_MAX
}

/** Reads how far a photo has to be turned, from the TIFF data of its EXIF. */
function readOrientation(tiff: Uint8Array): number {
  if (tiff.length < HEADER_LENGTH) {
    return ORIENTATION_UPRIGHT
  }
  const view = toView(tiff)
  const littleEndian = toAscii(tiff, 0, LITTLE_ENDIAN.length) === LITTLE_ENDIAN
  const directory = view.getUint32(FIRST_DIRECTORY_POINTER, littleEndian)
  const firstEntry = directory + ENTRY_COUNT_LENGTH
  if (firstEntry > tiff.length) {
    return ORIENTATION_UPRIGHT
  }
  const entryCount = view.getUint16(directory, littleEndian)
  for (const index of Array.from({ length: entryCount }).keys()) {
    const entry = firstEntry + index * ENTRY_LENGTH
    if (entry + ENTRY_LENGTH > tiff.length) {
      return ORIENTATION_UPRIGHT
    }
    if (view.getUint16(entry, littleEndian) === TAG_ORIENTATION) {
      return view.getUint16(entry + ENTRY_VALUE, littleEndian)
    }
  }
  return ORIENTATION_UPRIGHT
}

function withoutExifHeader(exif: Uint8Array) {
  return toAscii(exif, 0, EXIF_HEADER.length) === EXIF_HEADER
    ? exif.subarray(EXIF_HEADER.length)
    : exif
}

/**
 * TIFF data that says nothing but how far the photo has to be turned. Null for
 * a photo that is upright, which needs no such data.
 */
function toOrientationOnly(exif: Uint8Array): Uint8Array | null {
  const orientation = readOrientation(withoutExifHeader(exif))
  if (!isTurned(orientation)) {
    return null
  }
  const header = '4d4d002a00000008'
  const orientationEntry = `0112000300000001000${orientation}0000`
  const directory = `0001${orientationEntry}00000000`
  return Buffer.from(`${header}${directory}`, 'hex')
}

export { EXIF_HEADER, toOrientationOnly }
