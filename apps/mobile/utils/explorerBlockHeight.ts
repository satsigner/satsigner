const BLOCK_HEIGHT_DIGITS_REGEX = /^[0-9]+$/
// Digit grouping the user may copy from a displayed height ("334,997").
const BLOCK_HEIGHT_GROUPING_REGEX = /[,\s]/g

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
  return parseBlockHeightInput(
    text.replaceAll(BLOCK_HEIGHT_GROUPING_REGEX, ''),
    maxHeight
  )
}
