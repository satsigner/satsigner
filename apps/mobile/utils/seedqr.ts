import { getWordList } from '@/utils/bip39'

const STANDARD_WORD_DIGITS = 4
const COMPACT_WORD_BITS = 11
const VALID_SEED_WORD_COUNTS = new Set([12, 15, 18, 21, 24])
const VALID_STANDARD_LENGTHS = new Set(
  [...VALID_SEED_WORD_COUNTS].map((count) => count * STANDARD_WORD_DIGITS)
)
const VALID_COMPACT_LENGTHS = new Set(
  [...VALID_SEED_WORD_COUNTS].map((count) => count * COMPACT_WORD_BITS)
)

type StandardSeedQR = {
  value: string
  wordCount: number
}

/**
 * Null when the word count is not a BIP39 one or a word is not in the list.
 * Words are compared in NFKD, the form the BIP39 wordlists are stored in.
 */
export function encodeStandardSeedQR(
  mnemonic: string,
  wordList: string[]
): StandardSeedQR | null {
  const words = mnemonic.normalize('NFKD').trim().split(/\s+/).filter(Boolean)
  if (!VALID_SEED_WORD_COUNTS.has(words.length)) {
    return null
  }
  const indexes = words.map((word) => wordList.indexOf(word))
  if (indexes.includes(-1)) {
    return null
  }
  return {
    value: indexes
      .map((index) => index.toString().padStart(STANDARD_WORD_DIGITS, '0'))
      .join(''),
    wordCount: words.length
  }
}

function decodeStandardSeedQR(seedQR: string): string | null {
  const wordList = getWordList()
  const words: string[] = []

  for (let i = 0; i < seedQR.length; i += STANDARD_WORD_DIGITS) {
    const chunk = seedQR.slice(i, i + STANDARD_WORD_DIGITS)
    const index = Number.parseInt(chunk, 10)
    if (index < 0 || index >= wordList.length) {
      return null
    }
    words.push(wordList[index])
  }

  return words.join(' ')
}

function decodeCompactSeedQR(seedQR: string): string | null {
  const wordList = getWordList()
  const words: string[] = []
  const wordCount = Math.floor(seedQR.length / COMPACT_WORD_BITS)

  for (let i = 0; i < wordCount; i += 1) {
    const start = i * COMPACT_WORD_BITS
    const end = start + COMPACT_WORD_BITS
    const binaryChunk = seedQR.slice(start, end)
    const index = Number.parseInt(binaryChunk, 2)
    if (index < 0 || index >= wordList.length) {
      return null
    }
    words.push(wordList[index])
  }

  return words.join(' ')
}

export function detectAndDecodeSeedQR(data: string): string | null {
  const trimmed = data.trim()

  if (/^[01]+$/.test(trimmed) && VALID_COMPACT_LENGTHS.has(trimmed.length)) {
    return decodeCompactSeedQR(trimmed)
  }

  if (/^\d+$/.test(trimmed) && VALID_STANDARD_LENGTHS.has(trimmed.length)) {
    return decodeStandardSeedQR(trimmed)
  }

  if (/^[a-zA-Z\s]+$/.test(trimmed)) {
    const words = trimmed.toLowerCase().split(/\s+/).filter(Boolean)
    if (VALID_SEED_WORD_COUNTS.has(words.length)) {
      return words.join(' ')
    }
  }

  return null
}
