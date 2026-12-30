import * as nodeCrypto from 'node:crypto'

import * as SecureStore from 'expo-secure-store'
import { __store as secureStore } from 'expo-secure-store'
import QuickCrypto from 'react-native-quick-crypto'

import {
  AUTH_MODE_KEY,
  DURESS_KDF_KEY,
  DURESS_PIN_KEY,
  PIN_KDF_COMMIT_KEY,
  PIN_KEY,
  PIN_LENGTH_KEY,
  PIN_REKEY_JOURNAL_KEY
} from '@/config/auth'
import { useAuthStore } from '@/store/auth'
import { changePin, changePinOrFail } from '@/utils/pinChange'
import { setSessionPinDigest } from '@/utils/pinSession'

const sk = (key: string) => `1_${key}`

const CURRENT_PIN = '2468'

function request(newPin: string) {
  return { currentPin: CURRENT_PIN, newPin }
}

const defaultGetItem = jest
  .mocked(SecureStore.getItemAsync)
  .getMockImplementation()

function journalReEncrypt(oldDigest: string, newDigest: string) {
  secureStore[sk(PIN_REKEY_JOURNAL_KEY)] = JSON.stringify({
    fromDigest: oldDigest,
    slots: [],
    toDigest: newDigest
  })
  return Promise.resolve()
}

function keychainBusy() {
  return Promise.reject(new Error('keychain busy'))
}

describe('changePin', () => {
  beforeEach(async () => {
    setSessionPinDigest(null)
    for (const key of Object.keys(secureStore)) {
      delete secureStore[key]
    }
    jest
      .mocked(SecureStore.deleteItemAsync)
      .mockImplementation((key: string) => {
        delete secureStore[key]
        return Promise.resolve()
      })
    jest
      .mocked(QuickCrypto.pbkdf2Sync)
      .mockImplementation(
        (pin: string, salt: string, iterations: number, keylen: number) =>
          nodeCrypto.pbkdf2Sync(pin, salt, iterations, keylen, 'sha256')
      )
    useAuthStore.setState(useAuthStore.getInitialState(), true)
    await useAuthStore.getState().setPin(CURRENT_PIN)
    await useAuthStore.getState().setDuressPin('9999')
    useAuthStore.setState({ firstTime: false, requiresAuth: true })
  })

  it('rejects a wrong current PIN before anything else and writes nothing', async () => {
    const pinDigest = secureStore[sk(PIN_KEY)]
    const reEncrypt = jest.fn()

    await expect(
      changePin({ currentPin: '1111', newPin: '9999' }, reEncrypt)
    ).resolves.toBe('currentPinRejected')

    expect(reEncrypt).not.toHaveBeenCalled()
    expect(secureStore[sk(PIN_KEY)]).toBe(pinDigest)
    await expect(
      useAuthStore.getState().validatePin(CURRENT_PIN)
    ).resolves.toBe(true)
  })

  it('rejects a missing current PIN', async () => {
    await expect(
      changePinOrFail({ currentPin: '', newPin: '1357' }, jest.fn())
    ).resolves.toBe('currentPinRejected')
  })

  it('replaces a legacy default PIN without the current one', async () => {
    useAuthStore.setState({ requirePinMigration: true })

    await expect(
      changePin(
        { currentPin: '', newPin: '1357' },
        jest.fn().mockResolvedValue(undefined)
      )
    ).resolves.toBe('changed')
    await expect(useAuthStore.getState().validatePin('1357')).resolves.toBe(
      true
    )
  })

  it('rejects a new PIN equal to the duress PIN and writes nothing', async () => {
    const pinDigest = secureStore[sk(PIN_KEY)]
    const reEncrypt = jest.fn()

    await expect(changePin(request('9999'), reEncrypt)).resolves.toBe(
      'matchesDuress'
    )

    expect(reEncrypt).not.toHaveBeenCalled()
    expect(secureStore[sk(PIN_KEY)]).toBe(pinDigest)
    await expect(useAuthStore.getState().validatePin('2468')).resolves.toBe(
      true
    )
  })

  it('rejects the duress PIN even while duress is disabled', async () => {
    useAuthStore.getState().setDuressPinEnabled(false)

    await expect(changePin(request('9999'), jest.fn())).resolves.toBe(
      'matchesDuress'
    )
  })

  it('re-encrypts and keeps the duress PIN when the length is unchanged', async () => {
    const oldDigest = secureStore[sk(PIN_KEY)]
    const duressDigest = secureStore[sk(DURESS_PIN_KEY)]
    const reEncrypt = jest.fn().mockResolvedValue(undefined)

    await expect(changePin(request('1357'), reEncrypt)).resolves.toBe('changed')

    expect(reEncrypt).toHaveBeenCalledWith(oldDigest, secureStore[sk(PIN_KEY)])
    expect(secureStore[sk(DURESS_PIN_KEY)]).toBe(duressDigest)
    expect(useAuthStore.getState().duressPinEnabled).toBe(true)
    await expect(useAuthStore.getState().validatePin('1357')).resolves.toBe(
      true
    )
  })

  it('clears the duress PIN when switching from PIN to password mode', async () => {
    await expect(
      changePin(
        {
          authMode: 'password',
          currentPin: CURRENT_PIN,
          newPin: 'my-strong-password'
        },
        jest.fn().mockResolvedValue(undefined)
      )
    ).resolves.toBe('duressCleared')

    expect(secureStore[sk(AUTH_MODE_KEY)]).toBe('password')
    expect(useAuthStore.getState().authMode).toBe('password')
    expect(secureStore[sk(DURESS_PIN_KEY)]).toBeUndefined()
    expect(useAuthStore.getState().duressPinEnabled).toBe(false)
    await expect(
      useAuthStore.getState().validatePin('my-strong-password')
    ).resolves.toBe(true)
  })

  it('keeps the duress password when changing password without changing auth mode', async () => {
    await changePin(
      {
        authMode: 'password',
        currentPin: CURRENT_PIN,
        newPin: 'initial-password'
      },
      jest.fn().mockResolvedValue(undefined)
    )
    await useAuthStore.getState().setDuressPin('duress-password')

    await expect(
      changePin(
        {
          authMode: 'password',
          currentPin: 'initial-password',
          newPin: 'a-longer-new-password'
        },
        jest.fn().mockResolvedValue(undefined)
      )
    ).resolves.toBe('changed')

    expect(secureStore[sk(AUTH_MODE_KEY)]).toBe('password')
    expect(secureStore[sk(DURESS_PIN_KEY)]).toBeDefined()
    expect(useAuthStore.getState().duressPinEnabled).toBe(true)
  })

  it('clears the duress password when switching from password back to PIN mode', async () => {
    await changePin(
      {
        authMode: 'password',
        currentPin: CURRENT_PIN,
        newPin: 'initial-password'
      },
      jest.fn().mockResolvedValue(undefined)
    )
    await useAuthStore.getState().setDuressPin('duress-password')

    await expect(
      changePin(
        {
          authMode: 'pin',
          currentPin: 'initial-password',
          newPin: '1357'
        },
        jest.fn().mockResolvedValue(undefined)
      )
    ).resolves.toBe('duressCleared')

    expect(secureStore[sk(AUTH_MODE_KEY)]).toBe('pin')
    expect(useAuthStore.getState().authMode).toBe('pin')
    expect(secureStore[sk(DURESS_PIN_KEY)]).toBeUndefined()
    expect(useAuthStore.getState().duressPinEnabled).toBe(false)
    await expect(useAuthStore.getState().validatePin('1357')).resolves.toBe(
      true
    )
  })

  it('clears the duress PIN when the PIN length changes', async () => {
    await expect(
      changePin(request('135791'), jest.fn().mockResolvedValue(undefined))
    ).resolves.toBe('duressCleared')

    expect(secureStore[sk(PIN_LENGTH_KEY)]).toBe('6')
    expect(secureStore[sk(DURESS_PIN_KEY)]).toBeUndefined()
    expect(secureStore[sk(DURESS_KDF_KEY)]).toBeUndefined()
    expect(useAuthStore.getState().duressPinEnabled).toBe(false)
    await expect(useAuthStore.getState().validatePin('135791')).resolves.toBe(
      true
    )
  })

  it('reports a failed duress cleanup instead of a cleared duress PIN', async () => {
    jest
      .mocked(SecureStore.deleteItemAsync)
      .mockImplementation((key: string) => {
        if (key === sk(DURESS_PIN_KEY)) {
          return Promise.reject(new Error('keystore unavailable'))
        }
        delete secureStore[key]
        return Promise.resolve()
      })

    await expect(
      changePin(request('135791'), jest.fn().mockResolvedValue(undefined))
    ).resolves.toBe('duressClearFailed')

    expect(useAuthStore.getState().duressPinEnabled).toBe(true)
    await expect(useAuthStore.getState().validatePin('135791')).resolves.toBe(
      true
    )
  })

  it('clears the duress PIN on a length change even when stored length is missing', async () => {
    delete secureStore[sk(PIN_LENGTH_KEY)]

    await expect(
      changePin(request('135791'), jest.fn().mockResolvedValue(undefined))
    ).resolves.toBe('duressCleared')

    expect(secureStore[sk(DURESS_PIN_KEY)]).toBeUndefined()
    expect(useAuthStore.getState().duressPinEnabled).toBe(false)
  })

  it('keeps the duress PIN on an equal-length change when stored length is missing', async () => {
    delete secureStore[sk(PIN_LENGTH_KEY)]

    await expect(
      changePin(request('1357'), jest.fn().mockResolvedValue(undefined))
    ).resolves.toBe('changed')

    expect(secureStore[sk(DURESS_PIN_KEY)]).toBeDefined()
    expect(useAuthStore.getState().duressPinEnabled).toBe(true)
  })

  it('fails instead of skipping re-encryption when reading PIN_KEY throws', async () => {
    const pinDigest = secureStore[sk(PIN_KEY)]
    setSessionPinDigest(null)
    let pinReads = 0
    const mockGet = jest.mocked(SecureStore.getItemAsync)
    mockGet.mockImplementation((key: string) => {
      if (key === sk(PIN_KEY)) {
        pinReads += 1
        // First read is during validatePin; fail the subsequent read in getCurrentPinDigest.
        if (pinReads >= 2) {
          return Promise.reject(new Error('keychain locked'))
        }
      }
      return Promise.resolve(secureStore[key] ?? null)
    })
    const reEncrypt = jest.fn().mockResolvedValue(undefined)

    try {
      await expect(changePinOrFail(request('1357'), reEncrypt)).resolves.toBe(
        'reEncryptFailed'
      )

      expect(reEncrypt).not.toHaveBeenCalled()
      expect(secureStore[sk(PIN_KEY)]).toBe(pinDigest)
    } finally {
      mockGet.mockImplementation((key: string) =>
        Promise.resolve(secureStore[key] ?? null)
      )
    }
  })

  it('keeps the current PIN when re-encryption fails', async () => {
    const pinDigest = secureStore[sk(PIN_KEY)]
    const reEncrypt = jest.fn().mockRejectedValue(new Error('decrypt failed'))

    await expect(changePin(request('1357'), reEncrypt)).resolves.toBe(
      'reEncryptFailed'
    )

    expect(secureStore[sk(PIN_KEY)]).toBe(pinDigest)
    expect(useAuthStore.getState().duressPinEnabled).toBe(true)
  })

  it('sets a first PIN without re-encrypting', async () => {
    setSessionPinDigest(null)
    for (const key of Object.keys(secureStore)) {
      delete secureStore[key]
    }
    useAuthStore.setState({ firstTime: true, requiresAuth: false })
    const reEncrypt = jest.fn()

    await expect(
      changePin({ currentPin: '', newPin: '2468' }, reEncrypt)
    ).resolves.toBe('changed')

    expect(reEncrypt).not.toHaveBeenCalled()
    await expect(useAuthStore.getState().validatePin('2468')).resolves.toBe(
      true
    )
  })

  it('reports a failed change when the change throws', async () => {
    const pinDigest = secureStore[sk(PIN_KEY)]
    jest
      .mocked(SecureStore.getItemAsync)
      .mockRejectedValueOnce(new Error('keychain locked'))

    await expect(changePinOrFail(request('1357'), jest.fn())).resolves.toBe(
      'reEncryptFailed'
    )
    expect(secureStore[sk(PIN_KEY)]).toBe(pinDigest)
  })

  it('keeps the old PIN when the commit fails before it is journaled', async () => {
    const oldDigest = secureStore[sk(PIN_KEY)]
    jest
      .mocked(SecureStore.setItemAsync)
      .mockRejectedValueOnce(new Error('keychain locked'))

    await expect(
      changePinOrFail(request('1357'), jest.fn().mockResolvedValue(undefined))
    ).resolves.toBe('reEncryptFailed')
    expect(secureStore[sk(PIN_KEY)]).toBe(oldDigest)
  })

  it('keeps the new PIN when only the commit journal landed', async () => {
    function writeThrough(key: string, value: string) {
      secureStore[key] = value
      return Promise.resolve()
    }
    jest
      .mocked(SecureStore.setItemAsync)
      .mockImplementationOnce(writeThrough)
      .mockImplementationOnce(writeThrough)
      .mockImplementationOnce(keychainBusy)
      .mockImplementationOnce(keychainBusy)

    await expect(
      changePinOrFail(request('1357'), jest.fn().mockResolvedValue(undefined))
    ).resolves.toBe('changed')

    setSessionPinDigest(null)
    await expect(useAuthStore.getState().validatePin('1357')).resolves.toBe(
      true
    )
    await expect(useAuthStore.getState().validatePin('2468')).resolves.toBe(
      false
    )
  })

  it('reports the change once the commit is journaled even if cleanup fails', async () => {
    jest
      .mocked(SecureStore.deleteItemAsync)
      .mockRejectedValueOnce(new Error('keychain locked'))

    await expect(
      changePinOrFail(request('1357'), jest.fn().mockResolvedValue(undefined))
    ).resolves.toBe('changed')
    await expect(useAuthStore.getState().validatePin('1357')).resolves.toBe(
      true
    )
  })

  it('clears the re-key journal of the change it committed', async () => {
    await expect(changePin(request('1357'), journalReEncrypt)).resolves.toBe(
      'changed'
    )

    expect(secureStore[sk(PIN_REKEY_JOURNAL_KEY)]).toBeUndefined()
  })

  it('keeps an earlier re-key journal when the same PIN is set again', async () => {
    const stuckJournal = JSON.stringify({
      fromDigest: 'earlier-digest',
      slots: [],
      toDigest: 'stuck-digest'
    })
    secureStore[sk(PIN_REKEY_JOURNAL_KEY)] = stuckJournal
    const reEncrypt = jest.fn()

    await expect(changePin(request('2468'), reEncrypt)).resolves.toBe('changed')

    expect(reEncrypt).not.toHaveBeenCalled()
    expect(secureStore[sk(PIN_REKEY_JOURNAL_KEY)]).toBe(stuckJournal)
  })

  it('keeps both journals when it cannot read what a failed commit stored', async () => {
    const writes = { count: 0 }
    jest
      .mocked(SecureStore.setItemAsync)
      .mockImplementation((key: string, value: string) => {
        writes.count += 1
        if (writes.count < 4) {
          secureStore[key] = value
          return Promise.resolve()
        }
        jest
          .mocked(SecureStore.getItemAsync)
          .mockRejectedValue(new Error('keychain locked'))
        return Promise.reject(new Error('keychain busy'))
      })

    await expect(
      changePinOrFail(request('1357'), journalReEncrypt)
    ).resolves.toBe('reEncryptFailed')

    jest.mocked(SecureStore.getItemAsync).mockImplementation(defaultGetItem)
    expect(secureStore[sk(PIN_KDF_COMMIT_KEY)]).toBeDefined()
    expect(secureStore[sk(PIN_REKEY_JOURNAL_KEY)]).toBeDefined()
  })
})
