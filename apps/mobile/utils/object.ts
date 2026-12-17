/**
 * Narrows untyped input (parsed JSON, native payloads) to a plain key/value
 * object so its fields can be read and checked one by one. Arrays are
 * rejected.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Copy of the record without one key. */
export function omitKey<T>(
  record: Record<string, T>,
  key: string
): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key))
}

/** Copy of the record with only the given keys that it holds. */
export function pickKeys<T>(
  record: Record<string, T>,
  keys: readonly string[]
): Record<string, T> {
  return Object.fromEntries(
    keys
      .filter((key) => Object.hasOwn(record, key))
      .map((key) => [key, record[key]])
  )
}
