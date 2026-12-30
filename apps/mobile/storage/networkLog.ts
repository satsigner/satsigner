import { z } from 'zod'

import {
  NETWORK_CONTEXTS,
  NETWORK_EVENTS,
  NETWORK_LOG_MAX_ENTRIES,
  NETWORK_PROTOCOLS,
  NETWORK_STATUSES
} from '@/constants/networkLog'
import { createEncryptedLog } from '@/storage/encryptedLog'
import type { NetworkLogEntry } from '@/types/models/NetworkLog'

const NetworkEventSchema = z.custom<NetworkLogEntry['event']>(
  (value) => typeof value === 'string' && Object.hasOwn(NETWORK_EVENTS, value)
)

const NetworkLogEntrySchema = z.object({
  context: z.enum(NETWORK_CONTEXTS),
  durationMs: z.number().optional(),
  error: z.string().optional(),
  event: NetworkEventSchema,
  id: z.number().int().nonnegative(),
  method: z.string().optional(),
  operation: z.string().optional(),
  protocol: z.enum(NETWORK_PROTOCOLS),
  source: z.enum(['js', 'native']),
  status: z.enum(NETWORK_STATUSES),
  statusCode: z.number().optional(),
  time: z.number(),
  timeoutMs: z.number().optional(),
  url: z.string()
})

export const NETWORK_LOG_KEY_STORE_KEY = 'network_log_key'

const { clear: clearNetworkLogStorage, getStorage } = createEncryptedLog({
  keyStoreKey: NETWORK_LOG_KEY_STORE_KEY,
  storageId: 'mmkv.networklog'
})

// One key per slot: each entry costs a single small write, and the newest
// entries overwrite the oldest.
function slotKey(id: number): string {
  return String(id % NETWORK_LOG_MAX_ENTRIES)
}

function parseEntry(raw: string | undefined): NetworkLogEntry[] {
  if (!raw) {
    return []
  }
  try {
    const parsed = NetworkLogEntrySchema.safeParse(JSON.parse(raw))
    return parsed.success ? [parsed.data] : []
  } catch {
    return []
  }
}

export function persistNetworkLogEntry(entry: NetworkLogEntry): void {
  try {
    getStorage()?.set(slotKey(entry.id), JSON.stringify(entry))
  } catch {
    /* a request must not fail because its log entry could not be written */
  }
}

export function removeNetworkLogEntry(id: number): void {
  try {
    getStorage()?.remove(slotKey(id))
  } catch {
    /* best-effort, like the write */
  }
}

/** Stored entries, oldest first. */
export function readNetworkLogEntries(): NetworkLogEntry[] {
  const storage = getStorage()
  if (!storage) {
    return []
  }
  try {
    return storage
      .getAllKeys()
      .flatMap((key) => parseEntry(storage.getString(key)))
      .toSorted((left, right) => left.time - right.time || left.id - right.id)
  } catch {
    // Runs on launch: an unreadable log must not keep the app from opening.
    return []
  }
}

export { clearNetworkLogStorage }
