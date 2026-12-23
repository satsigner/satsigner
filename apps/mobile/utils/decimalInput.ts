const GROUPED_BY_COMMA = /^\d{1,3}(?:,\d{3})+\.\d+$/
const GROUPED_BY_DOT = /^\d{1,3}(?:\.\d{3})+,\d+$/

/**
 * Number pads show "," instead of "." for decimals in many regions, so a comma
 * counts as the decimal separator unless it groups thousands.
 */
function normalizeDecimalSeparator(text: string): string {
  if (GROUPED_BY_COMMA.test(text)) {
    return text.replaceAll(',', '')
  }
  if (GROUPED_BY_DOT.test(text)) {
    return text.replaceAll('.', '').replace(',', '.')
  }
  return text.replaceAll(',', '.')
}

/** Leaves only digits and one decimal point. */
function cleanDecimalInput(text: string): string {
  return normalizeDecimalSeparator(text.trim())
    .replaceAll(/[^0-9.]/g, '')
    .replace(/^(\d*\.?\d*).*$/, '$1')
}

/**
 * Turns a comma that was just typed into a decimal point. For fields that show
 * grouping commas themselves, where the other commas must stay as they are.
 */
function replaceTypedComma(text: string, previousText: string): string {
  if (text.length !== previousText.length + 1) {
    return text
  }
  const typedAt = [...text].findIndex(
    (character, index) => character !== previousText[index]
  )
  if (text[typedAt] !== ',') {
    return text
  }
  return `${text.slice(0, typedAt)}.${text.slice(typedAt + 1)}`
}

/**
 * The nearest allowed number for a text that is still being typed. A text that
 * holds no number yet counts as untouched and gives the fallback.
 */
function clampNumberText(
  text: string,
  { fallback, max, min }: { fallback: string; max: number; min: number }
): string {
  const typed = Number(text)
  if (text === '' || Number.isNaN(typed) || max < min) {
    return fallback
  }
  if (typed < min) {
    return String(min)
  }
  if (typed > max) {
    return String(max)
  }
  return String(typed)
}

export {
  clampNumberText,
  cleanDecimalInput,
  normalizeDecimalSeparator,
  replaceTypedComma
}
