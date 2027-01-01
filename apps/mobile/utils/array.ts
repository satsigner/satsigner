export function shuffle<T>(
  array: T[],
  random: () => number = Math.random
): T[] {
  const result = [...array]

  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }

  return result
}

/** Mirrors java.util.Collections.shuffle(list, random). */
export function shuffleWithJavaRandom<T>(
  array: T[],
  random: { nextInt(bound: number): number }
): T[] {
  const result = [...array]

  for (let i = result.length; i > 1; i -= 1) {
    const j = random.nextInt(i)
    ;[result[i - 1], result[j]] = [result[j], result[i - 1]]
  }

  return result
}

export function range(end: number, start = 0) {
  const result = []
  for (let i = start; i < end; i += 1) {
    result.push(i)
  }
  return result
}

export function chunk<T>(items: T[], size: number): T[][] {
  return range(Math.ceil(items.length / size)).map((index) =>
    items.slice(index * size, (index + 1) * size)
  )
}

/** Drops blank and repeated entries, keeping the first spelling of each. */
export function dedupeIgnoringCase(values: string[]): string[] {
  const unique = new Map<string, string>()
  for (const value of values) {
    const trimmed = value.trim()
    const key = trimmed.toLowerCase()
    if (trimmed && !unique.has(key)) {
      unique.set(key, trimmed)
    }
  }
  return [...unique.values()]
}

/**
 * Bucket items by a derived key, preserving input order within each bucket.
 * Lets a single bulk query replace per-parent child queries.
 */
export function groupBy<T, K>(items: T[], getKey: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>()
  for (const item of items) {
    const key = getKey(item)
    const bucket = groups.get(key)
    if (bucket) {
      bucket.push(item)
      continue
    }
    groups.set(key, [item])
  }
  return groups
}

/** Maps each key to the first item that has it, matching `Array#find`. */
export function indexFirstBy<T, K>(
  items: T[],
  getKey: (item: T) => K
): Map<K, T> {
  const index = new Map<K, T>()
  for (const item of items) {
    const key = getKey(item)
    if (!index.has(key)) {
      index.set(key, item)
    }
  }
  return index
}

/** The picked item, or the first one when nothing valid was picked. */
export function findByIdOrFirst<T extends { id: string }>(
  items: T[],
  pickedId: string | undefined
): T | undefined {
  return items.find((item) => item.id === pickedId) ?? items[0]
}

/**
 * Narrows untyped input (parsed JSON, native payloads) to an array of numbers,
 * such as serialized script or transaction bytes.
 */
export function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'number')
}

/**
 * Narrows untyped input (parsed JSON, native payloads) to an array of strings,
 * such as a cached list of pubkeys or a nostr tag.
 */
export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}
