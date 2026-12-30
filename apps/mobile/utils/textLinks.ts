import { isSafeHttpUrl } from '@/utils/url'

type TextSegment =
  | { type: 'text'; value: string }
  | { type: 'link'; url: string }

const BARE_HTTP_URL_RE = /https?:\/\/[^\s<>]+/gi
const TRAILING_PUNCTUATION_RE = /[.,!?;:'"]+$/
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

function trimTrailingDelimiters(raw: string): string {
  let trimmed = raw
  while (trimmed.length > 0) {
    const afterPunctuation = trimmed.replace(TRAILING_PUNCTUATION_RE, '')
    if (afterPunctuation !== trimmed) {
      trimmed = afterPunctuation
      continue
    }
    const lastChar = trimmed.at(-1)
    if (
      lastChar === ')' &&
      countOccurrences(trimmed, ')') > countOccurrences(trimmed, '(')
    ) {
      trimmed = trimmed.slice(0, -1)
      continue
    }
    if (
      lastChar === ']' &&
      countOccurrences(trimmed, ']') > countOccurrences(trimmed, '[')
    ) {
      trimmed = trimmed.slice(0, -1)
      continue
    }
    break
  }
  return trimmed
}

/** Splits plain text into literal text runs and safe http(s) URL runs. */
function parseTextLinks(text: string): TextSegment[] {
  const segments: TextSegment[] = []
  let lastIndex = 0

  for (const match of text.matchAll(BARE_HTTP_URL_RE)) {
    const [raw] = match
    const start = match.index ?? 0
    if (start > 0 && !BOUNDARY_BEFORE_URL_RE.test(text[start - 1])) {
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

export { parseTextLinks }
export type { TextSegment }
