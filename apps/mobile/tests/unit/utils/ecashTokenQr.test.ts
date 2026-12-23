import {
  getStaticTokenQrEcl,
  getTokenQrFrames,
  isTokenLongForStaticQr
} from '@/utils/ecashTokenQr'

function tokenOf(length: number) {
  return 'cashuB'.padEnd(length, 'x')
}

describe('ecashTokenQr', () => {
  it('uses the best error correction for a short token', () => {
    expect(getStaticTokenQrEcl(tokenOf(1273))).toBe('H')
    expect(isTokenLongForStaticQr(tokenOf(1273))).toBe(false)
  })

  it('lowers the error correction when a token does not fit otherwise', () => {
    expect(getStaticTokenQrEcl(tokenOf(1569))).toBe('Q')
    expect(getStaticTokenQrEcl(tokenOf(2953))).toBe('L')
    expect(isTokenLongForStaticQr(tokenOf(1569))).toBe(true)
  })

  it('has no static QR code for a token that fits in none', () => {
    expect(getStaticTokenQrEcl(tokenOf(2954))).toBeUndefined()
    expect(isTokenLongForStaticQr(tokenOf(2954))).toBe(true)
  })

  it('splits a long token into UR frames that wallets can read', () => {
    const frames = getTokenQrFrames(tokenOf(1569))
    expect(frames.length).toBeGreaterThan(1)
    expect(frames.every((frame) => /^ur:bytes\//i.test(frame))).toBe(true)
  })
})
