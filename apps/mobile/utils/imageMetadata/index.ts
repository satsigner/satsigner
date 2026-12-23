import { toAscii } from '@/utils/imageMetadata/bytes'
import { GIF_SIGNATURE, stripGif } from '@/utils/imageMetadata/gif'
import { JPEG_SIGNATURE, stripJpeg } from '@/utils/imageMetadata/jpeg'
import { PNG_SIGNATURE, stripPng } from '@/utils/imageMetadata/png'
import { isWebp, stripWebp } from '@/utils/imageMetadata/webp'

function startsWith(bytes: Uint8Array, signature: number[]) {
  return signature.every((byte, index) => bytes[index] === byte)
}

/**
 * Removes hidden data such as the location, the camera and the date from a
 * picture without touching the picture itself: only the parts needed to show it
 * stay. Returns null for a format this can't take apart, such as HEIC.
 */
function stripImageMetadata(bytes: Uint8Array): Uint8Array | null {
  if (startsWith(bytes, JPEG_SIGNATURE)) {
    return stripJpeg(bytes)
  }
  if (startsWith(bytes, PNG_SIGNATURE)) {
    return stripPng(bytes)
  }
  if (isWebp(bytes)) {
    return stripWebp(bytes)
  }
  if (toAscii(bytes, 0, GIF_SIGNATURE.length) === GIF_SIGNATURE) {
    return stripGif(bytes)
  }
  return null
}

export { stripImageMetadata }
