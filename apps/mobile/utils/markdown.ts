import type {
  MarkdownBlock,
  MarkdownInlineSegment,
  VisibleMarkdownBlock
} from '@/types/models/NostrMarkdown'
import { isUrlBoundaryBefore, trimTrailingDelimiters } from '@/utils/textLinks'
import { isSafeHttpUrl } from '@/utils/url'

const HEADING_RE = /^(#{1,6})\s+(.+)$/
const UL_RE = /^[-*+]\s+(.+)$/
const OL_RE = /^(\d+)[.)]\s*(.+)$/
const QUOTE_RE = /^>\s?(.+)$/
const HR_RE = /^(\*{3,}|-{3,}|_{3,})$/
const CODE_FENCE = '```'
const CODE_FENCE_RUN_RE = /^`+/
const CODE_LANGUAGE_RE = /^[\w#+.-]{1,20}$/

function trimLineStart(line: string): string {
  return line.trimStart()
}

const INLINE_RE_SOURCE =
  '(`[^`\\n]+`|\\[[^\\]]+\\]\\([^)]+\\)|https?:\\/\\/[^\\s<>]+|\\*\\*[^*\\n]+\\*\\*|__[^_\\n]+__|\\*[^*\\n]+\\*|_[^_\\n]+_)'
const BARE_URL_PREFIX_RE = /^https?:\/\//i

/** The label after an opening fence, kept only when it looks like a language name. */
function parseCodeLanguage(fenceLine: string): string | undefined {
  const label = fenceLine.trim().replace(CODE_FENCE_RUN_RE, '').trim()
  return CODE_LANGUAGE_RE.test(label) ? label : undefined
}

export function parseMarkdownBlocks(content: string): MarkdownBlock[] {
  const lines = content.replaceAll('\r\n', '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]
    const trimmedStart = trimLineStart(line)

    if (line.trim().length === 0) {
      blocks.push({ type: 'spacer' })
      index += 1
      continue
    }

    if (line.trim().startsWith(CODE_FENCE)) {
      const language = parseCodeLanguage(line)
      const codeLines: string[] = []
      index += 1
      while (
        index < lines.length &&
        !lines[index].trim().startsWith(CODE_FENCE)
      ) {
        codeLines.push(lines[index])
        index += 1
      }
      if (index < lines.length) {
        index += 1
      }
      blocks.push({
        type: 'code',
        value: codeLines.join('\n'),
        ...(language ? { language } : {})
      })
      continue
    }

    const headingMatch = trimmedStart.match(HEADING_RE)
    if (headingMatch) {
      blocks.push({
        level: headingMatch[1].length,
        segments: parseInlineSegments(headingMatch[2]),
        type: 'heading'
      })
      index += 1
      continue
    }

    if (HR_RE.test(line.trim())) {
      blocks.push({ type: 'hr' })
      index += 1
      continue
    }

    const quoteMatch = trimmedStart.match(QUOTE_RE)
    if (quoteMatch) {
      blocks.push({
        segments: parseInlineSegments(quoteMatch[1]),
        type: 'quote'
      })
      index += 1
      continue
    }

    const ulMatch = trimmedStart.match(UL_RE)
    if (ulMatch) {
      blocks.push({
        ordered: false,
        segments: parseInlineSegments(ulMatch[1]),
        type: 'list'
      })
      index += 1
      continue
    }

    const olMatch = trimmedStart.match(OL_RE)
    if (olMatch && olMatch[2].trim().length > 0) {
      blocks.push({
        index: Number.parseInt(olMatch[1], 10),
        ordered: true,
        segments: parseInlineSegments(olMatch[2].trim()),
        type: 'list'
      })
      index += 1
      continue
    }

    blocks.push({
      segments: parseInlineSegments(line),
      type: 'paragraph'
    })
    index += 1
  }

  return blocks
}

export function parseInlineSegments(text: string): MarkdownInlineSegment[] {
  const segments: MarkdownInlineSegment[] = []
  const inlineRe = new RegExp(INLINE_RE_SOURCE, 'gi')
  let lastIndex = 0

  for (
    let match = inlineRe.exec(text);
    match !== null;
    match = inlineRe.exec(text)
  ) {
    const [token] = match
    const start = match.index

    if (BARE_URL_PREFIX_RE.test(token)) {
      if (!isUrlBoundaryBefore(text, start)) {
        continue
      }
      const url = trimTrailingDelimiters(token)
      if (!url || !isSafeHttpUrl(url)) {
        continue
      }
      if (start > lastIndex) {
        segments.push({ type: 'text', value: text.slice(lastIndex, start) })
      }
      segments.push({ label: url, type: 'link', url })
      lastIndex = start + url.length
      inlineRe.lastIndex = lastIndex
      continue
    }

    if (start > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, start) })
    }

    if (token.startsWith('`') && token.endsWith('`')) {
      segments.push({ type: 'code', value: token.slice(1, -1) })
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      segments.push({
        segments: parseInlineSegments(token.slice(2, -2)),
        type: 'bold'
      })
    } else if (
      (token.startsWith('*') && token.endsWith('*')) ||
      (token.startsWith('_') && token.endsWith('_'))
    ) {
      segments.push({
        segments: parseInlineSegments(token.slice(1, -1)),
        type: 'italic'
      })
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
        segments.push({ label: linkMatch[1], type: 'link', url: linkMatch[2] })
      } else {
        segments.push({ type: 'text', value: token })
      }
    } else {
      segments.push({ type: 'text', value: token })
    }

    lastIndex = start + token.length
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) })
  }

  if (segments.length === 0) {
    segments.push({ type: 'text', value: text })
  }

  return segments
}

export function collapseMarkdownSpacers(
  blocks: MarkdownBlock[]
): VisibleMarkdownBlock[] {
  const items: VisibleMarkdownBlock[] = []
  let pendingBreak = false

  for (const block of blocks) {
    if (block.type === 'spacer') {
      pendingBreak = true
      continue
    }

    items.push({ afterBreak: pendingBreak, block })
    pendingBreak = false
  }

  return items
}
