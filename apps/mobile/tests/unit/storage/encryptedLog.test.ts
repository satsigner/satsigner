import * as SecureStore from 'expo-secure-store'

import { createEncryptedLog } from '@/storage/encryptedLog'

const OPTIONS = { keyStoreKey: 'test_log_key', storageId: 'mmkv.testlog' }

describe('encrypted log', () => {
  beforeEach(() => {
    createEncryptedLog(OPTIONS).getStorage()?.set('0', 'line')
  })

  it('clears file not opened yet', () => {
    expect(createEncryptedLog(OPTIONS).clear()).toBe(true)
    expect(createEncryptedLog(OPTIONS).getStorage()?.getAllKeys()).toHaveLength(
      0
    )
  })

  it('reports failed clear, then clears on retry', () => {
    const log = createEncryptedLog(OPTIONS)
    jest.spyOn(SecureStore, 'getItem').mockImplementationOnce(() => {
      throw new Error('keychain locked')
    })
    expect(log.clear()).toBe(false)
    expect(log.clear()).toBe(true)
    expect(log.getStorage()?.getAllKeys()).toHaveLength(0)
  })
})
