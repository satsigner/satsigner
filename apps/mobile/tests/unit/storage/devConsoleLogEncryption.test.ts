import * as SecureStore from 'expo-secure-store'
import { __store as secureStore } from 'expo-secure-store'
import * as mmkv from 'react-native-mmkv'

import {
  clearDevConsoleStorage,
  DEV_CONSOLE_LOG_KEY_STORE_KEY,
  persistDevConsoleEntry,
  readPreviousDevConsoleSession,
  rotateDevConsoleSession
} from '@/storage/devConsoleLog'

const HEX_32_CHARS = /^[0-9a-f]{32}$/

describe('dev console log encryption', () => {
  it('opens the log encrypted with a key kept in secure storage', () => {
    const createMMKV = jest.spyOn(mmkv, 'createMMKV')
    expect(secureStore[DEV_CONSOLE_LOG_KEY_STORE_KEY]).toBeUndefined()

    persistDevConsoleEntry({
      id: 0,
      level: 'info',
      message: 'line',
      scope: 'test',
      time: 0
    })
    readPreviousDevConsoleSession()

    const key = secureStore[DEV_CONSOLE_LOG_KEY_STORE_KEY]
    expect(key).toMatch(HEX_32_CHARS)
    expect(SecureStore.setItem).toHaveBeenCalledWith(
      DEV_CONSOLE_LOG_KEY_STORE_KEY,
      key,
      { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
    )
    expect(createMMKV).toHaveBeenCalledTimes(1)
    expect(createMMKV).toHaveBeenCalledWith(
      expect.objectContaining({ encryptionKey: key, encryptionType: 'AES-256' })
    )
  })

  it('degrades cleanly when secure storage is unavailable', () => {
    clearDevConsoleStorage()
    const getItemSpy = jest
      .spyOn(SecureStore, 'getItem')
      .mockImplementation(() => {
        throw new Error('keychain locked')
      })

    expect(() =>
      persistDevConsoleEntry({
        id: 1,
        level: 'info',
        message: 'line',
        scope: 'test',
        time: 1
      })
    ).not.toThrow()
    expect(rotateDevConsoleSession()).toStrictEqual([])
    expect(readPreviousDevConsoleSession()).toStrictEqual([])

    getItemSpy.mockRestore()
  })
})
