import {
  bigIntToBytes,
  bytesEqual,
  bytesToBigInt,
  xorBytes
} from '@/utils/byteArray'

describe('xorBytes', () => {
  it('xors each byte with the byte at the same index', () => {
    expect(
      xorBytes(
        new Uint8Array([0xff, 0x0f, 0x00]),
        new Uint8Array([0x0f, 0x0f, 0xaa])
      )
    ).toStrictEqual(new Uint8Array([0xf0, 0x00, 0xaa]))
  })
})

describe('bytesToBigInt', () => {
  it('reads bytes as a big-endian integer', () => {
    expect(bytesToBigInt(new Uint8Array([0x01, 0x00]))).toBe(256n)
  })
})

describe('bigIntToBytes', () => {
  it('writes a big-endian integer left-padded to the length', () => {
    expect(bigIntToBytes(256n, 4)).toStrictEqual(
      new Uint8Array([0x00, 0x00, 0x01, 0x00])
    )
  })

  it('round-trips with bytesToBigInt', () => {
    const bytes = Uint8Array.from(Buffer.from('00ff10ab', 'hex'))
    expect(bigIntToBytes(bytesToBigInt(bytes), bytes.length)).toStrictEqual(
      bytes
    )
  })
})

describe('bytesEqual', () => {
  it('matches arrays with the same bytes', () => {
    expect(
      bytesEqual(new Uint8Array([0, 20, 255]), new Uint8Array([0, 20, 255]))
    ).toBe(true)
  })

  it('matches a Buffer against a plain Uint8Array', () => {
    expect(
      bytesEqual(Buffer.from('0014ab', 'hex'), new Uint8Array([0, 20, 171]))
    ).toBe(true)
  })

  it('matches two empty arrays', () => {
    expect(bytesEqual(new Uint8Array(), new Uint8Array())).toBe(true)
  })

  it('rejects arrays of different lengths', () => {
    expect(bytesEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3]))).toBe(
      false
    )
  })

  it('rejects arrays that differ in one byte', () => {
    expect(
      bytesEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4]))
    ).toBe(false)
  })
})
