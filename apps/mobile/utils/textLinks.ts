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

/** Positions of the closing delimiters that no earlier opening one pairs with. */
function findUnmatchedClosers(
  value: string,
  open: string,
  close: string
): Set<number> {
  const unmatched = new Set<number>()
  let depth = 0
  for (let index = 0; index < value.length; index += 1) {
    const char = value.charAt(index)
    if (char === open) {
      depth += 1
    } else if (char === close && depth > 0) {
      depth -= 1
    } else if (char === close) {
      unmatched.add(index)
    }
  }
  return unmatched
}

function isUrlBoundaryBefore(text: string, start: number): boolean {
  return start === 0 || BOUNDARY_BEFORE_URL_RE.test(text[start - 1])
}

function trimTrailingDelimiters(raw: string): string {
  const unmatchedParens = findUnmatchedClosers(raw, '(', ')')
  const unmatchedBrackets = findUnmatchedClosers(raw, '[', ']')
  let end = raw.length

  while (
    end > 0 &&
    (TRAILING_PUNCTUATION_CHARS.has(raw.charAt(end - 1)) ||
      unmatchedParens.has(end - 1) ||
      unmatchedBrackets.has(end - 1))
  ) {
    end -= 1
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
