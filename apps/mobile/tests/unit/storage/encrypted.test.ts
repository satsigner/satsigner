import * as SecureStore from 'expo-secure-store'

import {
  deleteAllKeySecrets,
  deleteKeySecret,
  getAccountPasswordJournal,
  getKeySecret,
  storeAccountPasswordJournal,
  storeKeySecret
} from '@/storage/encrypted'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockStore: Record<string, string> = (SecureStore as any).__store

describe('encrypted storage', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    for (const key of Object.keys(mockStore)) {
      delete mockStore[key]
    }
  })

  describe('storeKeySecret', () => {
    it('stores secret and iv together in one versioned item', async () => {
      await storeKeySecret('acc-1', 0, 'encrypted-secret', 'iv-value')

      expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1)
      expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
        '1_key_secret.acc-1.0.pair',
        JSON.stringify({ iv: 'iv-value', secret: 'encrypted-secret' }),
        { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
      )
    })

    it('handles different key indices', async () => {
      await storeKeySecret('acc-1', 2, 'secret-2', 'iv-2')

      expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
        '1_key_secret.acc-1.2.pair',
        JSON.stringify({ iv: 'iv-2', secret: 'secret-2' }),
        { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
      )
    })

    it('rejects empty secret or iv', async () => {
      await expect(storeKeySecret('acc-1', 0, '', 'iv-1')).rejects.toThrow(
        'non-empty'
      )
      await expect(storeKeySecret('acc-1', 0, 'secret-1', '')).rejects.toThrow(
        'non-empty'
      )
    })

    it('removes the older split items once the pair is stored', async () => {
      await SecureStore.setItemAsync('1_key_secret.acc-1.0', 'old-secret')
      await SecureStore.setItemAsync('1_key_iv.acc-1.0', 'old-iv')

      await storeKeySecret('acc-1', 0, 'new-secret', 'new-iv')

      expect(mockStore['1_key_secret.acc-1.0']).toBeUndefined()
      expect(mockStore['1_key_iv.acc-1.0']).toBeUndefined()
      await expect(getKeySecret('acc-1', 0)).resolves.toStrictEqual({
        iv: 'new-iv',
        secret: 'new-secret'
      })
    })
  })

  describe('getKeySecret', () => {
    it('returns secret and iv when both exist', async () => {
      await storeKeySecret('acc-1', 0, 'my-secret', 'my-iv')
      const result = await getKeySecret('acc-1', 0)

      expect(result).toStrictEqual({ iv: 'my-iv', secret: 'my-secret' })
    })

    it('returns null when secret is missing', async () => {
      const result = await getKeySecret('acc-1', 99)
      expect(result).toBeNull()
    })

    it('returns null when iv is missing but secret exists', async () => {
      await SecureStore.setItemAsync('1_key_secret.acc-1.0', 'orphan-secret')
      const result = await getKeySecret('acc-1', 0)
      expect(result).toBeNull()
    })

    it('reads a secret stored by an older version as split items', async () => {
      await SecureStore.setItemAsync('1_key_secret.acc-1.0', 'legacy-secret')
      await SecureStore.setItemAsync('1_key_iv.acc-1.0', 'legacy-iv')

      await expect(getKeySecret('acc-1', 0)).resolves.toStrictEqual({
        iv: 'legacy-iv',
        secret: 'legacy-secret'
      })
    })

    it('prefers the pair over split items left by an interrupted write', async () => {
      await SecureStore.setItemAsync('1_key_secret.acc-1.0', 'old-secret')
      await SecureStore.setItemAsync('1_key_iv.acc-1.0', 'old-iv')
      await SecureStore.setItemAsync(
        '1_key_secret.acc-1.0.pair',
        JSON.stringify({ iv: 'new-iv', secret: 'new-secret' })
      )

      await expect(getKeySecret('acc-1', 0)).resolves.toStrictEqual({
        iv: 'new-iv',
        secret: 'new-secret'
      })
    })

    it('returns null instead of falling back to stale split items when pair is corrupt', async () => {
      await SecureStore.setItemAsync('1_key_secret.acc-1.0', 'stale-secret')
      await SecureStore.setItemAsync('1_key_iv.acc-1.0', 'stale-iv')
      await SecureStore.setItemAsync('1_key_secret.acc-1.0.pair', '{corrupt')

      await expect(getKeySecret('acc-1', 0)).resolves.toBeNull()
    })
  })

  describe('deleteKeySecret', () => {
    it('deletes the pair and any split secret and iv entries', async () => {
      await storeKeySecret('acc-1', 0, 'secret', 'iv')
      await deleteKeySecret('acc-1', 0)

      expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(
        '1_key_secret.acc-1.0.pair'
      )
      expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(
        '1_key_secret.acc-1.0'
      )
      expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(
        '1_key_iv.acc-1.0'
      )
    })

    it('confirms data is gone after delete', async () => {
      await storeKeySecret('acc-1', 0, 'secret', 'iv')
      await deleteKeySecret('acc-1', 0)
      const result = await getKeySecret('acc-1', 0)
      expect(result).toBeNull()
    })
  })

  describe('deleteAllKeySecrets', () => {
    it('deletes secrets for all key indices', async () => {
      await storeKeySecret('acc-1', 0, 'secret-0', 'iv-0')
      await storeKeySecret('acc-1', 1, 'secret-1', 'iv-1')
      await storeKeySecret('acc-1', 2, 'secret-2', 'iv-2')

      await deleteAllKeySecrets('acc-1', 3)

      const result0 = await getKeySecret('acc-1', 0)
      const result1 = await getKeySecret('acc-1', 1)
      const result2 = await getKeySecret('acc-1', 2)

      expect(result0).toBeNull()
      expect(result1).toBeNull()
      expect(result2).toBeNull()
    })

    it('deletes no key slot for a keyCount of 0', async () => {
      await storeKeySecret('acc-1', 0, 'secret-0', 'iv-0')

      await deleteAllKeySecrets('acc-1', 0)

      await expect(getKeySecret('acc-1', 0)).resolves.not.toBeNull()
    })

    it('deletes the copy an interrupted password change left behind', async () => {
      await storeAccountPasswordJournal('acc-1', 'journal-1', 'iv-1')
      await storeAccountPasswordJournal('acc-2', 'journal-2', 'iv-2')

      await deleteAllKeySecrets('acc-1', 1)

      await expect(getAccountPasswordJournal('acc-1')).resolves.toBeNull()
      await expect(getAccountPasswordJournal('acc-2')).resolves.toStrictEqual({
        iv: 'iv-2',
        secret: 'journal-2'
      })
    })

    it('rejects when that copy cannot be deleted, so a wipe tries again', async () => {
      await storeAccountPasswordJournal('acc-1', 'journal-1', 'iv-1')
      jest
        .mocked(SecureStore.deleteItemAsync)
        .mockRejectedValueOnce(new Error('keychain error'))

      await expect(deleteAllKeySecrets('acc-1', 0)).rejects.toThrow(
        'keychain error'
      )
    })

    it('does not affect other accounts', async () => {
      await storeKeySecret('acc-1', 0, 'secret-1', 'iv-1')
      await storeKeySecret('acc-2', 0, 'secret-2', 'iv-2')

      await deleteAllKeySecrets('acc-1', 1)

      const result1 = await getKeySecret('acc-1', 0)
      const result2 = await getKeySecret('acc-2', 0)

      expect(result1).toBeNull()
      expect(result2).toStrictEqual({ iv: 'iv-2', secret: 'secret-2' })
    })

    it('attempts every key deletion even when one rejects', async () => {
      await storeKeySecret('acc-1', 0, 'secret-0', 'iv-0')
      await storeKeySecret('acc-1', 1, 'secret-1', 'iv-1')

      const deleteMock = jest.mocked(SecureStore.deleteItemAsync)
      const original = deleteMock.getMockImplementation()
      deleteMock.mockImplementation((key: string) => {
        if (key === '1_key_secret.acc-1.0.pair') {
          return Promise.reject(new Error('keychain error'))
        }
        return original ? original(key) : Promise.resolve()
      })

      await expect(deleteAllKeySecrets('acc-1', 2)).rejects.toThrow(
        'keychain error'
      )

      if (original) {
        deleteMock.mockImplementation(original)
      }
      await expect(getKeySecret('acc-1', 1)).resolves.toBeNull()
    })
  })
})
