import { createMMKV } from 'react-native-mmkv'

const STATUS_HASH_CACHE_PREFIX = 'electrum:statusHash:'

const storage = createMMKV({ id: 'mmkv.satsigner' })

type StatusHashMap = Record<string, string | null>

function cacheKey(accountId: string, serverUrl: string): string {
  return `${STATUS_HASH_CACHE_PREFIX}${accountId}:${serverUrl}`
}

/**
 * Load cached Electrum `blockchain.scripthash.subscribe` status hashes for an
 * account on a specific server endpoint. Keyed by serverUrl so switching
 * networks/servers never reuses stale hashes.
 */
function getAccountStatusHashCache(
  accountId: string,
  serverUrl: string
): StatusHashMap {
  const raw = storage.getString(cacheKey(accountId, serverUrl))
  if (!raw) {
    return {}
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    const result: StatusHashMap = {}
    for (const [address, value] of Object.entries(parsed)) {
      if (value === null || typeof value === 'string') {
        result[address] = value
      }
    }
    return result
  } catch {
    return {}
  }
}

/**
 * Persist updated Electrum status hashes for an account on a server endpoint,
 * merging with any existing cached entries.
 */
function mergeAccountStatusHashCache(
  accountId: string,
  serverUrl: string,
  updates: StatusHashMap
): void {
  if (Object.keys(updates).length === 0) {
    return
  }
  const existing = getAccountStatusHashCache(accountId, serverUrl)
  storage.set(
    cacheKey(accountId, serverUrl),
    JSON.stringify({ ...existing, ...updates })
  )
}

function removeKeysStartingWith(prefix: string): void {
  for (const key of storage.getAllKeys()) {
    if (key.startsWith(prefix)) {
      storage.remove(key)
    }
  }
}

function clearAccountStatusHashCache(accountId: string): void {
  removeKeysStartingWith(`${STATUS_HASH_CACHE_PREFIX}${accountId}:`)
}

/** The cache lists wallet addresses, so a wipe must not leave it behind. */
function clearAllStatusHashCaches(): void {
  removeKeysStartingWith(STATUS_HASH_CACHE_PREFIX)
}

export {
  clearAccountStatusHashCache,
  clearAllStatusHashCaches,
  getAccountStatusHashCache,
  mergeAccountStatusHashCache
}
export type { StatusHashMap }
