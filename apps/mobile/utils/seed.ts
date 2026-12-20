import { MNEMONIC_WORD_COUNTS } from '@/types/bips/39'
import type { MnemonicWordCount } from '@/types/bips/39'
import type { Secret } from '@/types/models/Account'
import { randomNum } from '@/utils/crypto'

const DECIMAL_INDEX_PATTERN = /^\d+$/
const MAX_MNEMONIC_WORD_COUNT: MnemonicWordCount = 24

function parseKeyIndex(raw: string | string[] | undefined) {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (value === undefined || value === '') {
    return 0
  }
  if (!DECIMAL_INDEX_PATTERN.test(value)) {
    return null
  }
  return Number.parseInt(value, 10)
}

function normalizeSeedWord(word: string) {
  return word.normalize('NFKD').trim().toLowerCase()
}

function splitMnemonicWords(mnemonic: string) {
  return mnemonic.replaceAll(',', ' ').trim().split(/\s+/).filter(Boolean)
}

function normalizeMnemonic(mnemonic: string) {
  return splitMnemonicWords(mnemonic).map(normalizeSeedWord).join(' ')
}

function toSeedLayoutCount(wordCount: number) {
  return (
    MNEMONIC_WORD_COUNTS.find((count) => wordCount <= count) ??
    MAX_MNEMONIC_WORD_COUNT
  )
}

/**
 * Returns a shuffled 3 word list that contains the correct seed word
 */
function getConfirmWordCandidates(
  currentWord: string,
  seedWords: NonNullable<Secret['mnemonic']>
) {
  const seedWordsArray = seedWords.split(' ')
  const uniqueSeedWords = [...new Set(seedWordsArray)]

  if (!currentWord || uniqueSeedWords.length < 3) {
    return [currentWord, '', ''].slice(0, 3)
  }

  const candidates: string[] = [currentWord]

  while (candidates.length < 3) {
    const newCandidate =
      seedWordsArray[Math.floor(randomNum() * seedWordsArray.length)]
    if (!candidates.includes(newCandidate)) {
      candidates.push(newCandidate)
    }
  }

  let currentIndex = candidates.length
  let randomIndex: number

  while (currentIndex > 0) {
    randomIndex = Math.floor(randomNum() * currentIndex)
    currentIndex -= 1
    ;[candidates[currentIndex], candidates[randomIndex]] = [
      candidates[randomIndex],
      candidates[currentIndex]
    ]
  }

  return candidates
}

export {
  getConfirmWordCandidates,
  normalizeMnemonic,
  normalizeSeedWord,
  parseKeyIndex,
  splitMnemonicWords,
  toSeedLayoutCount
}
