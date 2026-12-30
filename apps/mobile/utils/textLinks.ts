import { isSafeHttpUrl } from '@/utils/url'

type TextSegment =
  | { type: 'text'; value: string }
  | { type: 'link'; url: string }

const BARE_HTTP_URL_RE = /https?:\/\/[^\s<>]+/gi
const TRAILING_PUNCTUATION_CHARS = new Set([
  '.',
  ',',
  '!',
  '?',
  ';',
  ':',
  "'",
  '"'
])
const BOUNDARY_BEFORE_URL_RE = /[\s([{-]/

function countOccurrences(value: string, char: string): number {
  let count = 0
  for (const ch of value) {
    if (ch === char) {
      count += 1
    }
  }
  return count
}

function isUrlBoundaryBefore(text: string, start: number): boolean {
  return start === 0 || BOUNDARY_BEFORE_URL_RE.test(text[start - 1])
}

function trimTrailingDelimiters(raw: string): string {
  let unmatchedParens = countOccurrences(raw, ')') - countOccurrences(raw, '(')
  let unmatchedBrackets =
    countOccurrences(raw, ']') - countOccurrences(raw, '[')
  let end = raw.length

  while (end > 0) {
    const lastChar = raw.charAt(end - 1)
    if (TRAILING_PUNCTUATION_CHARS.has(lastChar)) {
      end -= 1
    } else if (lastChar === ')' && unmatchedParens > 0) {
      unmatchedParens -= 1
      end -= 1
    } else if (lastChar === ']' && unmatchedBrackets > 0) {
      unmatchedBrackets -= 1
      end -= 1
    } else {
      break
    }
  }

  return raw.slice(0, end)
}

/** Splits plain text into literal text runs and safe http(s) URL runs. */
function parseTextLinks(text: string): TextSegment[] {
  const segments: TextSegment[] = []
  let lastIndex = 0

  for (const match of text.matchAll(BARE_HTTP_URL_RE)) {
    const [raw] = match
    const start = match.index ?? 0
    if (!isUrlBoundaryBefore(text, start)) {
      continue
    }
    const url = trimTrailingDelimiters(raw)

    if (!url || !isSafeHttpUrl(url)) {
      continue
    }

    if (start > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, start) })
    }
    segments.push({ type: 'link', url })
    lastIndex = start + url.length
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) })
  }

  if (segments.length === 0) {
    segments.push({ type: 'text', value: text })
  }

  return segments
}

export { isUrlBoundaryBefore, parseTextLinks, trimTrailingDelimiters }
export type { TextSegment }
