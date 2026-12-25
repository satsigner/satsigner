import * as SecureStore from 'expo-secure-store'
import { createMMKV } from 'react-native-mmkv'
import type { MMKV } from 'react-native-mmkv'
import QuickCrypto from 'react-native-quick-crypto'

import { SECURE_STORE_OPTIONS } from '@/storage/encrypted'

// MMKV's AES-256 takes at most 32 key bytes: 16 random bytes as hex.
const ENCRYPTION_KEY_BYTES = 16

type EncryptedLogOptions = {
  keyStoreKey: string
  storageId: string
}

/**
 * MMKV file for log entries, opened on first use. The key lives in secure
 * storage, so the log file is unreadable on its own.
 */
export function createEncryptedLog({
  keyStoreKey,
  storageId
}: EncryptedLogOptions) {
  const opened: { hasFailed: boolean; storage: MMKV | null } = {
    hasFailed: false,
    storage: null
  }

  function createEncryptionKey(): string {
    const key = Buffer.from(
      QuickCrypto.randomBytes(ENCRYPTION_KEY_BYTES)
    ).toString('hex')
    SecureStore.setItem(keyStoreKey, key, SECURE_STORE_OPTIONS)
    return key
  }

  function openStorage(encryptionKey: string): MMKV {
    return createMMKV({
      encryptionKey,
      encryptionType: 'AES-256',
      id: storageId
    })
  }

  function getStorage(): MMKV | null {
    if (opened.storage) {
      return opened.storage
    }

    // Each write would repeat the slow keychain read.
    if (opened.hasFailed) {
      return null
    }
    try {
      const storedKey = SecureStore.getItem(keyStoreKey)
      const storage = openStorage(storedKey ?? createEncryptionKey())
      if (!storedKey) {
        // Whatever is on disk was written without this key: drop it.
        storage.clearAll()
      }
      opened.storage = storage
      return storage
    } catch {
      opened.hasFailed = true
      return null
    }
  }

  /** False when entries may still be on disk. */
  function clear(): boolean {
    try {
      const storedKey = opened.storage ? null : SecureStore.getItem(keyStoreKey)
      const storage = storedKey ? openStorage(storedKey) : opened.storage
      storage?.clearAll()
      return true
    } catch {
      return false
    } finally {
      opened.hasFailed = false
      opened.storage = null
    }
  }

  return { clear, getStorage }
}
