import { isSameMintUrl, normalizeMintUrl } from '@/utils/ecashMintUrl'

describe('ecashMintUrl', () => {
  it('ignores a slash at the end, spaces around and the case of the host', () => {
    expect(normalizeMintUrl(' HTTPS://Mint.Example.com/ ')).toBe(
      'https://mint.example.com'
    )
    expect(
      isSameMintUrl('https://mint.example.com', 'https://mint.example.com//')
    ).toBe(true)
  })

  it('keeps mints with different paths apart', () => {
    expect(
      isSameMintUrl(
        'https://mint.example.com/Bitcoin',
        'https://mint.example.com/bitcoin'
      )
    ).toBe(false)
  })
})
