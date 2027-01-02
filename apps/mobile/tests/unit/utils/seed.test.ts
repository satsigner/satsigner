import { getWordList } from '@/utils/bip39'
import {
  getConfirmWordCandidates,
  normalizeMnemonic,
  normalizeSeedWord,
  parseKeyIndex,
  splitMnemonicWords,
  toMnemonicColumns,
  toSeedLayoutCount
} from '@/utils/seed'

function makeWords(count: number) {
  return Array.from({ length: count }, (_, index) => `word${index + 1}`)
}

describe('seed utils', () => {
  describe('getConfirmWordCandidates', () => {
    it('should return a 3 word shuffled list', async () => {
      const seedWords =
        'sponsor duty eyebrow defense poverty client effort simple risk sauce what surface'
      const seedWordsArray = seedWords.split(' ')

      const candidates = await getConfirmWordCandidates('sponsor', seedWords)

      expect(candidates).toHaveLength(3)
      expect(candidates[0]).not.toBe(candidates[1])
      expect(candidates[1]).not.toBe(candidates[2])
      expect(candidates[0]).not.toBe(candidates[2])
      expect(seedWordsArray.includes(candidates[0])).toBeTruthy()
      expect(seedWordsArray.includes(candidates[1])).toBeTruthy()
      expect(seedWordsArray.includes(candidates[2])).toBeTruthy()
    })
  })

  describe('parseKeyIndex', () => {
    it('defaults to the first key when the param is missing', () => {
      expect(parseKeyIndex(undefined)).toBe(0)
      expect(parseKeyIndex('')).toBe(0)
    })

    it('parses a decimal index and takes the first of repeated params', () => {
      expect(parseKeyIndex('2')).toBe(2)
      expect(parseKeyIndex(['1', '3'])).toBe(1)
    })

    it('rejects anything that is not a plain decimal index', () => {
      expect(parseKeyIndex('-1')).toBeNull()
      expect(parseKeyIndex('1.5')).toBeNull()
      expect(parseKeyIndex('0x1')).toBeNull()
      expect(parseKeyIndex('abc')).toBeNull()
    })
  })

  describe('normalizeSeedWord', () => {
    it('trims and lowercases a typed word', () => {
      expect(normalizeSeedWord(' Abandon ')).toBe('abandon')
    })

    it('matches the NFKD form the BIP39 wordlists use', () => {
      const composed = 'nébuleux'
      expect(normalizeSeedWord(composed)).toBe(composed.normalize('NFKD'))
      expect(getWordList('french')).toContain(normalizeSeedWord(composed))
    })
  })

  describe('normalizeMnemonic', () => {
    it('reads differently typed copies of one mnemonic as the same', () => {
      expect(normalizeMnemonic('  Abandon\tabandon,\nABOUT ')).toBe(
        'abandon abandon about'
      )
    })
  })

  describe('splitMnemonicWords', () => {
    it('splits on commas and any whitespace', () => {
      expect(
        splitMnemonicWords(' visa,toddler  sentence\nrival ')
      ).toStrictEqual(['visa', 'toddler', 'sentence', 'rival'])
    })

    it('returns no words for an empty mnemonic', () => {
      expect(splitMnemonicWords('')).toStrictEqual([])
      expect(splitMnemonicWords(' , ')).toStrictEqual([])
    })
  })

  describe('toMnemonicColumns', () => {
    it.each([
      [12, [4, 4, 4]],
      [20, [7, 7, 6]],
      [22, [8, 8, 6]],
      [24, [8, 8, 8]]
    ])('splits %i words into columns', (count, columnLengths) => {
      const columns = toMnemonicColumns(makeWords(count))

      expect(columns.map((column) => column.length)).toStrictEqual(
        columnLengths
      )
      expect(columns.flat().map(({ word }) => word)).toStrictEqual(
        makeWords(count)
      )
    })

    it('numbers the words from one, top to bottom', () => {
      const [, secondColumn] = toMnemonicColumns(makeWords(12))

      expect(secondColumn[0]).toStrictEqual({ position: 5, word: 'word5' })
    })

    it('returns empty columns without words', () => {
      expect(toMnemonicColumns([])).toStrictEqual([[], [], []])
    })
  })

  describe('toSeedLayoutCount', () => {
    it('rounds up to the nearest supported word count', () => {
      expect(toSeedLayoutCount(0)).toBe(12)
      expect(toSeedLayoutCount(12)).toBe(12)
      expect(toSeedLayoutCount(13)).toBe(15)
      expect(toSeedLayoutCount(24)).toBe(24)
    })

    it('caps at 24 words', () => {
      expect(toSeedLayoutCount(25)).toBe(24)
    })
  })
})
