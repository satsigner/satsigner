/** Cell text a CSV reader would otherwise misread. */
const CELL_NEEDS_QUOTES_PATTERN = /[",\r\n]|^'|'$/

// Spreadsheets run a cell that starts with one of these as a formula. Some
// locales also split cells at semicolons or tabs, even inside quotes.
const FORMULA_START_PATTERN = /(^|[;\t\r\n])(?=[=+\-@\t\r])/g

/** Writes one CSV cell, quoting it (`""` escapes a quote) when needed. */
export function toCsvCell(value: string | boolean | undefined): string {
  const text = value === undefined ? '' : String(value)
  return CELL_NEEDS_QUOTES_PATTERN.test(text)
    ? `"${text.replaceAll('"', '""')}"`
    : text
}

/** Cell with text from outside the app, kept from running as a formula. */
export function toSafeCsvCell(value: string | undefined): string {
  return toCsvCell(value?.replaceAll(FORMULA_START_PATTERN, "$1'"))
}
