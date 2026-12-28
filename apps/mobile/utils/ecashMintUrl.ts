const TRAILING_SLASHES = /\/+$/
const SCHEME_AND_HOST = /^[a-z][a-z\d+.-]*:\/\/[^/]+/i

/** One spelling per mint URL. The path keeps its case, servers may need it. */
export function normalizeMintUrl(url: string): string {
  return url
    .trim()
    .replace(TRAILING_SLASHES, '')
    .replace(SCHEME_AND_HOST, (origin) => origin.toLowerCase())
}

export function isSameMintUrl(a: string, b: string): boolean {
  return normalizeMintUrl(a) === normalizeMintUrl(b)
}
