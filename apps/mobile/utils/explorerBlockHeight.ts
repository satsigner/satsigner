const BLOCK_HEIGHT_DIGITS_REGEX = /^[0-9]+$/
// Thousands grouping as shown for heights elsewhere ("334,997", "334 997").
const GROUPED_BLOCK_HEIGHT_REGEX = /^\d{1,3}([, ]\d{3})+$/
const BLOCK_HEIGHT_SEPARATOR_REGEX = /[, ]/g

export function parseBlockHeightInput(text: string, maxHeight: number) {
  if (!BLOCK_HEIGHT_DIGITS_REGEX.test(text)) {
    return null
  }
  const height = Number(text)
  if (!Number.isSafeInteger(height) || height > maxHeight) {
    return null
  }
  return height
}

export function parseGroupedBlockHeightInput(text: string, maxHeight: number) {
  const trimmed = text.trim()
  if (!GROUPED_BLOCK_HEIGHT_REGEX.test(trimmed)) {
    return parseBlockHeightInput(trimmed, maxHeight)
  }
  return parseBlockHeightInput(
    trimmed.replaceAll(BLOCK_HEIGHT_SEPARATOR_REGEX, ''),
    maxHeight
  )
}
