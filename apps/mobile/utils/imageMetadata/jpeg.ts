import { concatBytes, utf8ToBytes } from '@noble/hashes/utils'

import { readBlocks, toAscii, toView } from '@/utils/imageMetadata/bytes'
import {
  EXIF_HEADER,
  toOrientationOnly
} from '@/utils/imageMetadata/orientation'

const MARKER_PREFIX = 0xff
const MARKER = {
  APP0: 0xe0,
  APP1: 0xe1,
  APP14: 0xee,
  APP2: 0xe2,
  END_OF_IMAGE: 0xd9,
  PICTURE_FIRST: 0xc0,
  PICTURE_LAST: 0xdd,
  RESTART_FIRST: 0xd0,
  RESTART_LAST: 0xd7,
  START_OF_SCAN: 0xda
} as const
const JPEG_SIGNATURE = [MARKER_PREFIX, 0xd8, MARKER_PREFIX]
const JPEG_START_LENGTH = 2
const MARKER_LENGTH = 2
const SIZE_LENGTH = 2
const DATA_START = MARKER_LENGTH + SIZE_LENGTH
const ADOBE_HEADER = 'Adobe'
const ICC_PROFILE_HEADER = 'ICC_PROFILE\0'
const JFIF_HEADER = 'JFIF\0'
const JFIF_LENGTH_WITHOUT_THUMBNAIL = 18

type JpegSegment = NonNullable<ReturnType<typeof readSegment>>

/** Markers that may stand inside compressed data, or bytes that are none. */
function isScanData(next: number | undefined) {
  return (
    next === undefined ||
    next === 0 ||
    next === MARKER_PREFIX ||
    (next >= MARKER.RESTART_FIRST && next <= MARKER.RESTART_LAST)
  )
}

/** Compressed image data ends at the first marker that is not part of it. */
function findScanEnd(bytes: Uint8Array, start: number): number {
  for (
    let position = bytes.indexOf(MARKER_PREFIX, start);
    position !== -1;
    position = bytes.indexOf(MARKER_PREFIX, position + 1)
  ) {
    if (!isScanData(bytes[position + 1])) {
      return position
    }
  }
  return -1
}

/** The marker segment at `start`, with the compressed data that follows it. */
function readSegment(bytes: Uint8Array, start: number) {
  const marker = bytes[start + 1]
  const sizeStart = start + MARKER_LENGTH
  if (bytes[start] !== MARKER_PREFIX || marker === undefined) {
    return null
  }
  if (marker === MARKER.END_OF_IMAGE) {
    return {
      bytes: bytes.subarray(start, sizeStart),
      end: sizeStart,
      isLast: true,
      marker
    }
  }
  if (sizeStart + SIZE_LENGTH > bytes.length) {
    return null
  }
  const headerEnd = sizeStart + toView(bytes).getUint16(sizeStart)
  const end =
    marker === MARKER.START_OF_SCAN ? findScanEnd(bytes, headerEnd) : headerEnd
  if (end < sizeStart + SIZE_LENGTH || end > bytes.length) {
    return null
  }
  return { bytes: bytes.subarray(start, end), end, isLast: false, marker }
}

function hasHeader(segment: Uint8Array, header: string) {
  return toAscii(segment, DATA_START, header.length) === header
}

function isPictureSegment({ bytes, marker }: JpegSegment) {
  switch (marker) {
    case MARKER.APP0: {
      return (
        hasHeader(bytes, JFIF_HEADER) &&
        bytes.length === JFIF_LENGTH_WITHOUT_THUMBNAIL
      )
    }
    case MARKER.APP2: {
      return hasHeader(bytes, ICC_PROFILE_HEADER)
    }
    case MARKER.APP14: {
      return hasHeader(bytes, ADOBE_HEADER)
    }
    default: {
      return marker >= MARKER.PICTURE_FIRST && marker <= MARKER.PICTURE_LAST
    }
  }
}

function buildExifSegment(tiff: Uint8Array) {
  const exif = concatBytes(utf8ToBytes(EXIF_HEADER), tiff)
  const header = Uint8Array.of(MARKER_PREFIX, MARKER.APP1, 0, 0)
  toView(header).setUint16(MARKER_LENGTH, SIZE_LENGTH + exif.length)
  return concatBytes(header, exif)
}

function cleanSegment(segment: JpegSegment): Uint8Array[] {
  const { bytes, marker } = segment
  if (marker === MARKER.APP1 && hasHeader(bytes, EXIF_HEADER)) {
    const orientation = toOrientationOnly(bytes.subarray(DATA_START))
    return orientation ? [buildExifSegment(orientation)] : []
  }
  return isPictureSegment(segment) ? [bytes] : []
}

/** Anything after the end of the image, such as a motion photo, goes too. */
function stripJpeg(bytes: Uint8Array): Uint8Array | null {
  const segments = readBlocks(JPEG_START_LENGTH, (start) =>
    readSegment(bytes, start)
  )
  return (
    segments &&
    concatBytes(
      bytes.subarray(0, JPEG_START_LENGTH),
      ...segments.flatMap(cleanSegment)
    )
  )
}

export { JPEG_SIGNATURE, stripJpeg }
