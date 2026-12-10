import * as SecureStore from 'expo-secure-store'
import { createMMKV } from 'react-native-mmkv'
import type { MMKV } from 'react-native-mmkv'
import QuickCrypto from 'react-native-quick-crypto'

import { DEV_CONSOLE_PERSISTED_SLOTS } from '@/constants/devConsole'
import type { DevConsoleEntry } from '@/types/models/DevConsole'
import { isRecord } from '@/utils/object'

const STORAGE_ID = 'mmkv.devconsole'
export const DEV_CONSOLE_LOG_KEY_STORE_KEY = 'dev_console_log_key'
// MMKV's AES-256 takes at most 32 key bytes: 16 random bytes as hex.
const ENCRYPTION_KEY_BYTES = 16

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
}

const opened: { storage: MMKV | null } = { storage: null }

function createEncryptionKey(): string {
  const key = Buffer.from(
    QuickCrypto.randomBytes(ENCRYPTION_KEY_BYTES)
  ).toString('hex')
  SecureStore.setItem(DEV_CONSOLE_LOG_KEY_STORE_KEY, key, SECURE_STORE_OPTIONS)
  return key
}

/**
 * Opened on first use so production builds, which never log, never touch the
 * keychain. The key lives in secure storage, so the log file is unreadable
 * on its own.
 */
function getStorage(): MMKV | null {
  if (opened.storage) {
    return opened.storage
  }
  try {
    const storedKey = SecureStore.getItem(DEV_CONSOLE_LOG_KEY_STORE_KEY)
    const storage = createMMKV({
      encryptionKey: storedKey ?? createEncryptionKey(),
      encryptionType: 'AES-256',
      id: STORAGE_ID
    })
    if (!storedKey) {
      // Whatever is on disk was written without this key: drop it.
      storage.clearAll()
    }
    opened.storage = storage
    return storage
  } catch {
    return null
  }
}

const CURRENT_SLOT_PREFIX = 'current:'
const PREVIOUS_SESSION_KEY = 'previous'

// One key per slot: each entry costs a single small synchronous write, even
// when a loop floods the log.
function slotKey(id: number): string {
  return `${CURRENT_SLOT_PREFIX}${id % DEV_CONSOLE_PERSISTED_SLOTS}`
}

function isEntry(value: unknown): value is DevConsoleEntry {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.time === 'number' &&
    typeof value.level === 'string' &&
    typeof value.scope === 'string' &&
    typeof value.message === 'string'
  )
}

function parseEntry(raw: string | undefined): DevConsoleEntry | null {
  if (!raw) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    return isEntry(parsed) ? parsed : null
  } catch {
    return null
  }
}

function readCurrentSession(storage: MMKV): DevConsoleEntry[] {
  return storage
    .getAllKeys()
    .filter((key) => key.startsWith(CURRENT_SLOT_PREFIX))
    .map((key) => parseEntry(storage.getString(key)))
    .filter((entry) => entry !== null)
    .toSorted((left, right) => left.id - right.id)
}

export function persistDevConsoleEntry(entry: DevConsoleEntry): void {
  const storage = getStorage()
  if (!storage) {
    return
  }
  try {
    storage.set(slotKey(entry.id), JSON.stringify(entry))
  } catch {
    /* best-effort diagnostic logging */
  }
}

/**
 * Moves the last run's entries aside as the previous session and starts an
 * empty current one. Call once per app launch.
 */
export function rotateDevConsoleSession(): DevConsoleEntry[] {
  const storage = getStorage()
  if (!storage) {
    return []
  }
  const previous = readCurrentSession(storage)
  if (previous.length > 0) {
    // Write PREVIOUS_SESSION_KEY before removing current slots so a crash
    // mid-rotation does not drop the previous session's logs.
    storage.set(PREVIOUS_SESSION_KEY, JSON.stringify(previous))
  }
  for (const key of storage.getAllKeys()) {
    if (key.startsWith(CURRENT_SLOT_PREFIX)) {
      storage.remove(key)
    }
  }
  if (previous.length > 0) {
    return previous
  }
  return readPreviousDevConsoleSession()
}

export function readPreviousDevConsoleSession(): DevConsoleEntry[] {
  const storage = getStorage()
  if (!storage) {
    return []
  }
  const raw = storage.getString(PREVIOUS_SESSION_KEY)
  if (!raw) {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isEntry) : []
  } catch {
    return []
  }
}

export function clearDevConsoleStorage(): void {
  if (opened.storage) {
    try {
      opened.storage.clearAll()
    } catch {
      /* best-effort */
    }
    opened.storage = null
    return
  }
  try {
    const storedKey = SecureStore.getItem(DEV_CONSOLE_LOG_KEY_STORE_KEY)
    if (storedKey) {
      createMMKV({
        encryptionKey: storedKey,
        encryptionType: 'AES-256',
        id: STORAGE_ID
      }).clearAll()
    }
  } catch {
    /* best-effort */
  }
}
