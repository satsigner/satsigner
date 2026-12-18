import { getWordList } from '@/utils/bip39'
import { detectAndDecodeSeedQR, encodeStandardSeedQR } from '@/utils/seedqr'

describe('seedqr', () => {
  const wordList = getWordList()
  const twelveWords =
    'abandon ability able about above absent absorb abstract absurd abuse access accident'

  it('encodes and decodes a 12-word Standard SeedQR', () => {
    const encoded = encodeStandardSeedQR(twelveWords, wordList)
    expect(encoded?.wordCount).toBe(12)
    expect(encoded?.value).toHaveLength(48)
    expect(detectAndDecodeSeedQR(encoded?.value ?? '')).toBe(twelveWords)
  })

  it('collapses surrounding and repeated whitespace before encoding', () => {
    const spaced = `  ${twelveWords.replaceAll(' ', ' \n\t ')}  `
    expect(encodeStandardSeedQR(spaced, wordList)).toStrictEqual(
      encodeStandardSeedQR(twelveWords, wordList)
    )
  })

  it('returns null for a word missing from the list', () => {
    const withTypo = twelveWords.replace('abandon', 'abandonn')
    expect(encodeStandardSeedQR(withTypo, wordList)).toBeNull()
  })

  it('returns null for an empty mnemonic or a non-BIP39 word count', () => {
    expect(encodeStandardSeedQR('', wordList)).toBeNull()
    expect(encodeStandardSeedQR('abandon ability able', wordList)).toBeNull()
  })

  it('matches composed accented words against the NFKD wordlist', () => {
    const spanishList = getWordList('spanish')
    const composed = spanishList
      .slice(0, 12)
      .map((word) => word.normalize('NFC'))
      .join(' ')
    expect(composed).not.toBe(composed.normalize('NFKD'))
    expect(encodeStandardSeedQR(composed, spanishList)?.value).toBe(
      Array.from({ length: 12 }, (_, index) =>
        index.toString().padStart(4, '0')
      ).join('')
    )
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
