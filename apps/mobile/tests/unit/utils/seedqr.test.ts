import { getWordList } from '@/utils/bip39'
import { detectAndDecodeSeedQR, encodeStandardSeedQR } from '@/utils/seedqr'

describe('seedqr', () => {
  const wordList = getWordList()
  const twelveWords =
    'abandon ability able about above absent absorb abstract absurd abuse access accident'

  it('encodes and decodes a 12-word Standard SeedQR', () => {
    const encoded = encodeStandardSeedQR(twelveWords, wordList)
    expect(encoded).toHaveLength(48)
    expect(detectAndDecodeSeedQR(encoded)).toBe(twelveWords)
  })

  it('decodes a 12-word binary CompactSeedQR instead of misclassifying as decimal', () => {
    const bits = twelveWords
      .split(' ')
      .map((word) => wordList.indexOf(word).toString(2).padStart(11, '0'))
      .join('')
    expect(bits).toHaveLength(132)
    expect(detectAndDecodeSeedQR(bits)).toBe(twelveWords)
  })

  it('decodes a 24-word binary CompactSeedQR', () => {
    const twentyFourWords = `${twelveWords} ${twelveWords}`
    const bits = twentyFourWords
      .split(' ')
      .map((word) => wordList.indexOf(word).toString(2).padStart(11, '0'))
      .join('')
    expect(bits).toHaveLength(264)
    expect(detectAndDecodeSeedQR(bits)).toBe(twentyFourWords)
  })

  it('returns null instead of throwing on out-of-range numeric QRs', () => {
    expect(detectAndDecodeSeedQR('20269999')).toBeNull()
    expect(detectAndDecodeSeedQR('9999'.repeat(12))).toBeNull()
  })

  it('normalizes uppercase and multiline plaintext mnemonics', () => {
    const multiline = twelveWords.toUpperCase().replaceAll(' ', '\n')
    expect(detectAndDecodeSeedQR(multiline)).toBe(twelveWords)
  })
})
