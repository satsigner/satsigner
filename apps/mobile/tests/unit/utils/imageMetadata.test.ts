import { crc32 } from 'node:zlib'

import { stripImageMetadata } from '@/utils/imageMetadata'

const GPS_TEXT = 'GPS 38.7223 N 9.1393 W'
const JPEG_START = [0xff, 0xd8]
const JPEG_END = [0xff, 0xd9]
const JFIF = segment(0xe0, [...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0])
const ICC_PROFILE = segment(0xe2, ascii('ICC_PROFILE\0profile'))
const TABLES = segment(0xdb, [1, 2, 3])
const SCAN = [
  ...segment(0xda, [1, 1, 0]),
  10,
  0xff,
  0,
  11,
  0xff,
  0xd0,
  12,
  0xff,
  0,
  13
]
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const ORIENTATION_ROTATED = 6
const ORIENTATION_TIFF = [
  ...hex('4d4d002a0000000800010112000300000001'),
  0,
  ORIENTATION_ROTATED,
  ...hex('000000000000')
]
const GIF_START = [...ascii('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, ...colors(2)]
const GIF_IMAGE = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x81, ...colors(4), 2, 1, 5, 0]
const GIF_END = [0x3b]

function ascii(text: string) {
  return [...Buffer.from(text, 'latin1')]
}

function segment(marker: number, payload: number[]) {
  return [0xff, marker, 0, payload.length + 2, ...payload]
}

function hex(text: string) {
  return [...Buffer.from(text, 'hex')]
}

function colors(count: number) {
  return Array.from({ length: count * 3 }, () => 0x21)
}

function gifExtension(label: number, parts: number[][]) {
  return [0x21, label, ...parts.flatMap((part) => [part.length, ...part]), 0]
}

function exifTiff(orientation: number, littleEndian = false) {
  const tiff = littleEndian
    ? [...hex('49492a000800000001001201030001000000'), orientation, 0, 0, 0]
    : [...hex('4d4d002a0000000800010112000300000001'), 0, orientation, 0, 0]
  return [...tiff, ...ascii(GPS_TEXT)]
}

function exif(orientation: number, littleEndian = false) {
  return segment(0xe1, [
    ...ascii('Exif\0\0'),
    ...exifTiff(orientation, littleEndian)
  ])
}

function pngChunk(type: string, data: number[]) {
  return [0, 0, 0, data.length, ...ascii(type), ...data, 1, 2, 3, 4]
}

function webpChunk(type: string, data: number[]) {
  const padding = data.length % 2 === 0 ? [] : [0]
  return [...ascii(type), data.length, 0, 0, 0, ...data, ...padding]
}

function webp(chunks: number[]) {
  return [
    ...ascii('RIFF'),
    chunks.length + 4,
    0,
    0,
    0,
    ...ascii('WEBP'),
    ...chunks
  ]
}

function strip(bytes: number[]) {
  const stripped = stripImageMetadata(Uint8Array.from(bytes))
  return stripped ? [...stripped] : null
}

function toText(bytes: number[] | null) {
  return Buffer.from(bytes ?? []).toString('latin1')
}

describe('stripImageMetadata', () => {
  it('removes all but the picture from a JPEG', () => {
    const picture = [...JFIF, ...ICC_PROFILE, ...TABLES, ...SCAN]

    expect(
      strip([
        ...JPEG_START,
        ...exif(1),
        ...segment(0xe1, ascii(`http://ns.adobe.com/xap/1.0/\0${GPS_TEXT}`)),
        ...segment(0xe2, ascii(`MPF\0${GPS_TEXT}`)),
        ...segment(0xed, ascii(`Photoshop 3.0\0${GPS_TEXT}`)),
        ...segment(0xfe, ascii(GPS_TEXT)),
        ...segment(0xe0, ascii(`JFXX\0${GPS_TEXT}`)),
        ...segment(0xe0, ascii(`JFIF\0${GPS_TEXT}`)),
        ...segment(0xf0, ascii(GPS_TEXT)),
        ...picture,
        ...JPEG_END
      ])
    ).toStrictEqual([...JPEG_START, ...picture, ...JPEG_END])
  })

  it('removes what follows the end of a JPEG, such as a motion photo', () => {
    const photo = [...JPEG_START, ...TABLES, ...SCAN, ...JPEG_END]

    expect(strip([...photo, ...JPEG_START, ...exif(1)])).toStrictEqual(photo)
  })

  it('keeps every scan of a progressive JPEG', () => {
    const photo = [
      ...JPEG_START,
      ...TABLES,
      ...SCAN,
      ...segment(0xc4, [1, 2]),
      ...SCAN,
      ...JPEG_END
    ]

    expect(strip(photo)).toStrictEqual(photo)
  })

  it.each([
    ['big endian', false],
    ['little endian', true]
  ])('keeps how a photo is turned, from %s data', (_order, littleEndian) => {
    const stripped = strip([
      ...JPEG_START,
      ...exif(ORIENTATION_ROTATED, littleEndian),
      ...TABLES,
      ...SCAN,
      ...JPEG_END
    ])

    expect(toText(stripped)).not.toContain('GPS')
    expect(stripped?.slice(0, 38)).toStrictEqual([
      ...JPEG_START,
      ...segment(0xe1, [...ascii('Exif\0\0'), ...ORIENTATION_TIFF])
    ])
  })

  it('reads a JPEG with fill bytes before the end of its data', () => {
    const photo = [...JPEG_START, ...TABLES, ...SCAN, 0xff, ...JPEG_END]

    expect(strip(photo)).toStrictEqual(photo)
  })

  it('gives up on a JPEG that is cut off', () => {
    expect(strip([...JPEG_START, ...TABLES, ...SCAN])).toBeNull()
    expect(strip([...JPEG_START, 0xff, 0xe1, 0xff, 0xff, 1])).toBeNull()
  })

  it('removes the metadata chunks of a PNG', () => {
    const header = pngChunk('IHDR', [1, 2, 3])
    const data = pngChunk('IDAT', [4, 5, 6])
    const end = pngChunk('IEND', [])

    expect(
      strip([
        ...PNG_SIGNATURE,
        ...header,
        ...pngChunk('eXIf', ascii(GPS_TEXT)),
        ...pngChunk('iTXt', ascii(GPS_TEXT)),
        ...pngChunk('caBX', ascii(GPS_TEXT)),
        ...data,
        ...end,
        ...ascii(GPS_TEXT)
      ])
    ).toStrictEqual([...PNG_SIGNATURE, ...header, ...data, ...end])
  })

  it('keeps how a PNG is turned', () => {
    const typeAndData = [...ascii('eXIf'), ...ORIENTATION_TIFF]
    const checksum = Buffer.alloc(4)
    checksum.writeUInt32BE(crc32(Uint8Array.from(typeAndData)))
    const end = pngChunk('IEND', [])

    expect(
      strip([
        ...PNG_SIGNATURE,
        ...pngChunk('eXIf', exifTiff(ORIENTATION_ROTATED)),
        ...end
      ])
    ).toStrictEqual([
      ...PNG_SIGNATURE,
      0,
      0,
      0,
      ORIENTATION_TIFF.length,
      ...typeAndData,
      ...checksum,
      ...end
    ])
  })

  it('gives up on a PNG that is cut off', () => {
    expect(strip([...PNG_SIGNATURE, ...pngChunk('IDAT', [1])])).toBeNull()
  })

  it('removes the metadata chunks of a WebP and the flags for them', () => {
    const flagsWithMetadata = 0x10 + 0x08 + 0x04
    const picture = webpChunk('VP8 ', [1, 2, 3])

    expect(
      strip(
        webp([
          ...webpChunk('VP8X', [flagsWithMetadata, 0, 0, 0]),
          ...picture,
          ...webpChunk('EXIF', ascii(GPS_TEXT)),
          ...webpChunk('XMP ', ascii(GPS_TEXT)),
          ...webpChunk('C2PA', ascii(GPS_TEXT))
        ])
      )
    ).toStrictEqual(webp([...webpChunk('VP8X', [0x10, 0, 0, 0]), ...picture]))
  })

  it.each([
    ['plain EXIF', []],
    ['EXIF with a header', ascii('Exif\0\0')]
  ])('keeps how a WebP is turned, from %s', (_name, header) => {
    const picture = webpChunk('VP8 ', [1, 2, 3])

    expect(
      strip(
        webp([
          ...webpChunk('VP8X', [0x08 + 0x04, 0, 0, 0]),
          ...picture,
          ...webpChunk('EXIF', [...header, ...exifTiff(ORIENTATION_ROTATED)])
        ])
      )
    ).toStrictEqual(
      webp([
        ...webpChunk('VP8X', [0x08, 0, 0, 0]),
        ...picture,
        ...webpChunk('EXIF', ORIENTATION_TIFF)
      ])
    )
  })

  it('removes hidden data inside the frames of an animated WebP', () => {
    const frameHeader = Array.from({ length: 16 }, () => 7)
    const picture = webpChunk('VP8 ', [1, 2, 3])

    expect(
      strip(
        webp(
          webpChunk('ANMF', [
            ...frameHeader,
            ...picture,
            ...webpChunk('META', ascii(GPS_TEXT))
          ])
        )
      )
    ).toStrictEqual(webp(webpChunk('ANMF', [...frameHeader, ...picture])))
  })

  it('gives up on a WebP that is cut off', () => {
    expect(strip(webp(webpChunk('VP8 ', [1, 2, 3])).slice(0, -1))).toBeNull()
    expect(strip(webp(webpChunk('ANMF', [1, 2])))).toBeNull()
  })

  it('removes comments and hidden data from an animated GIF', () => {
    const loop = gifExtension(0xff, [ascii('NETSCAPE2.0'), [1, 0, 0]])
    const timing = gifExtension(0xf9, [[0, 1, 0, 0]])

    expect(
      strip([
        ...GIF_START,
        ...loop,
        ...gifExtension(0xfe, [ascii(GPS_TEXT)]),
        ...gifExtension(0xff, [ascii('XMP DataXMP'), ascii(GPS_TEXT)]),
        ...timing,
        ...GIF_IMAGE,
        ...timing,
        ...GIF_IMAGE,
        ...GIF_END,
        ...ascii(GPS_TEXT)
      ])
    ).toStrictEqual([
      ...GIF_START,
      ...loop,
      ...timing,
      ...GIF_IMAGE,
      ...timing,
      ...GIF_IMAGE,
      ...GIF_END
    ])
  })

  it('gives up on a GIF that is cut off', () => {
    expect(strip([...GIF_START, ...GIF_IMAGE])).toBeNull()
    expect(strip([...GIF_START, ...GIF_IMAGE.slice(0, -2)])).toBeNull()
  })

  it.each([
    ['HEIC', [0, 0, 0, 24, ...ascii('ftypheic')]],
    ['an empty file', []]
  ])('gives up on %s', (_name, bytes) => {
    expect(strip(bytes)).toBeNull()
  })
})
