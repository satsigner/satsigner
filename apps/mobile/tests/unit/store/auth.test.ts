import * as nodeCrypto from 'node:crypto'

import { __store as secureStore } from 'expo-secure-store'
import QuickCrypto from 'react-native-quick-crypto'

import {
  AUTH_MODE_KEY,
  DEFAULT_PIN_MAX_TRIES,
  DURESS_PIN_KEY,
  PIN_KDF_KEY,
  PIN_KEY,
  PIN_LENGTH_KEY,
  SALT_KEY
} from '@/config/auth'
import {
  applyColdStartLock,
  migrateAuthPersistedState,
  useAuthStore
} from '@/store/auth'
import { getPin } from '@/utils/pin'
import { commitPinMaterial, parseKdf, preparePinMaterial } from '@/utils/pinKdf'
import { getSessionPinDigest, setSessionPinDigest } from '@/utils/pinSession'

const sk = (key: string) => `1_${key}`

function legacyDigest(pin: string, salt: string): string {
  return nodeCrypto.pbkdf2Sync(pin, salt, 10_000, 32, 'sha256').toString('hex')
}

describe('auth store PIN handling', () => {
  beforeEach(() => {
    setSessionPinDigest(null)
    for (const key of Object.keys(secureStore)) {
      delete secureStore[key]
    }
    jest
      .mocked(QuickCrypto.pbkdf2Sync)
      .mockImplementation(
        (pin: string, salt: string, iterations: number, keylen: number) =>
          nodeCrypto.pbkdf2Sync(pin, salt, iterations, keylen, 'sha256')
      )
  })

  it('setPin stores the digest, its KDF config, the PIN length, and auth mode', async () => {
    await useAuthStore.getState().setPin('246810')

    expect(secureStore[sk(PIN_KEY)]).toMatch(/^[0-9a-f]{64}$/)
    expect(parseKdf(secureStore[sk(PIN_KDF_KEY)])).not.toBeNull()
    expect(secureStore[sk(PIN_LENGTH_KEY)]).toBe('6')
    expect(secureStore[sk(AUTH_MODE_KEY)]).toBe('pin')
    expect(useAuthStore.getState().authMode).toBe('pin')
    expect(secureStore[sk(SALT_KEY)]).toMatch(/^[0-9a-f]{32}$/)
  })

  it('setPin supports password mode and validates password credentials', async () => {
    await useAuthStore.getState().setPin('correct-horse-battery', 'password')

    expect(secureStore[sk(AUTH_MODE_KEY)]).toBe('password')
    expect(secureStore[sk(PIN_LENGTH_KEY)]).toBeUndefined()
    expect(useAuthStore.getState().authMode).toBe('password')
    await expect(
      useAuthStore.getState().validatePin('correct-horse-battery')
    ).resolves.toBe(true)
    await expect(
      useAuthStore.getState().validatePin('wrong-password')
    ).resolves.toBe(false)
  })

  it('clearPin drops the password mode with the credential', async () => {
    await useAuthStore.getState().setPin('correct-horse-battery', 'password')

    await useAuthStore.getState().clearPin()

    expect(secureStore[sk(AUTH_MODE_KEY)]).toBeUndefined()
    expect(useAuthStore.getState().authMode).toBe('pin')
  })

  it('toggles scramblePinKeyboard in store state', () => {
    expect(useAuthStore.getState().scramblePinKeyboard).toBe(false)
    useAuthStore.getState().setScramblePinKeyboard(true)
    expect(useAuthStore.getState().scramblePinKeyboard).toBe(true)
    useAuthStore.getState().setScramblePinKeyboard(false)
    expect(useAuthStore.getState().scramblePinKeyboard).toBe(false)
  })

  it('validatePin accepts the PIN just set and rejects others', async () => {
    await useAuthStore.getState().setPin('246810')

    await expect(useAuthStore.getState().validatePin('246810')).resolves.toBe(
      true
    )
    await expect(useAuthStore.getState().validatePin('246811')).resolves.toBe(
      false
    )
    await expect(useAuthStore.getState().validatePin('2468')).resolves.toBe(
      false
    )
  })

  it('validatePin verifies legacy digests written before KDF tracking', async () => {
    const salt = '00112233445566778899aabbccddeeff'
    secureStore[sk(SALT_KEY)] = salt
    secureStore[sk(PIN_KEY)] = legacyDigest('1234', salt)
    // no PIN_KDF_KEY: pre-upgrade install

    await expect(useAuthStore.getState().validatePin('1234')).resolves.toBe(
      true
    )
    await expect(useAuthStore.getState().validatePin('0000')).resolves.toBe(
      false
    )
  })

  it('setDuressPin does not clobber the main PIN salt', async () => {
    await useAuthStore.getState().setPin('1234')
    const saltAfterMainPin = secureStore[sk(SALT_KEY)]

    await useAuthStore.getState().setDuressPin('4321')

    expect(secureStore[sk(SALT_KEY)]).toBe(saltAfterMainPin)
    await expect(useAuthStore.getState().validatePin('1234')).resolves.toBe(
      true
    )
  })

  it('setPin reuses the salt so a later PIN change does not invalidate duress', async () => {
    await useAuthStore.getState().setPin('1234')
    const saltAfterMainPin = secureStore[sk(SALT_KEY)]
    await useAuthStore.getState().setDuressPin('4321')
    const duressDigest = secureStore[sk(DURESS_PIN_KEY)]
    expect(useAuthStore.getState().duressPinEnabled).toBe(true)

    await useAuthStore.getState().setPin('5678')

    expect(secureStore[sk(SALT_KEY)]).toBe(saltAfterMainPin)
    expect(secureStore[sk(DURESS_PIN_KEY)]).toBe(duressDigest)
    await expect(useAuthStore.getState().validatePin('5678')).resolves.toBe(
      true
    )
    await expect(useAuthStore.getState().validatePin('1234')).resolves.toBe(
      false
    )
  })

  it('changing the PIN in an unlocked session rebinds the session key', async () => {
    await useAuthStore.getState().setPin('1234')
    const oldDigest = secureStore[sk(PIN_KEY)]
    setSessionPinDigest(oldDigest)

    const material = await preparePinMaterial('5678')
    await commitPinMaterial(material)

    expect(getSessionPinDigest()).toBe(material.digest)
    await expect(getPin()).resolves.toBe(secureStore[sk(PIN_KEY)])
    await expect(useAuthStore.getState().validatePin('5678')).resolves.toBe(
      true
    )
    await expect(useAuthStore.getState().validatePin('1234')).resolves.toBe(
      false
    )
  })

  it('applyColdStartLock locks when auth is required and PIN is not skipped', () => {
    const locked = {
      lockTriggered: false,
      requiresAuth: true,
      skipPin: false
    }
    applyColdStartLock(locked)
    expect(locked.lockTriggered).toBe(true)

    const skipped = {
      lockTriggered: false,
      requiresAuth: true,
      skipPin: true
    }
    applyColdStartLock(skipped)
    expect(skipped.lockTriggered).toBe(false)

    const noAuth = {
      lockTriggered: false,
      requiresAuth: false,
      skipPin: false
    }
    applyColdStartLock(noAuth)
    expect(noAuth.lockTriggered).toBe(false)
  })
})

describe('auth store PIN tries', () => {
  afterEach(() => {
    useAuthStore.setState(useAuthStore.getInitialState(), true)
  })

  it('incrementPinTries counts down from tries persisted before a restart', () => {
    useAuthStore.setState({ pinMaxTries: 3, pinTries: 1 })

    expect(useAuthStore.getState().incrementPinTries()).toStrictEqual({
      left: 1,
      status: 'counting'
    })
    expect(useAuthStore.getState().incrementPinTries()).toStrictEqual({
      status: 'exhausted'
    })
    expect(useAuthStore.getState().pinTries).toBe(3)
  })

  it('incrementPinTries normalizes invalid stored limits', () => {
    useAuthStore.setState({ pinMaxTries: 0, pinTries: 0 })

    expect(useAuthStore.getState().incrementPinTries()).toStrictEqual({
      left: DEFAULT_PIN_MAX_TRIES - 1,
      status: 'counting'
    })
  })

  it('incrementPinTries never locks the pad under the wipe policy', () => {
    useAuthStore.setState({ pinMaxTries: 10, pinTries: 8 })

    useAuthStore.getState().incrementPinTries()

    expect(useAuthStore.getState().pinLockedUntil).toBe(0)
  })
})

describe('auth store - setPinTriesPolicy', () => {
  afterEach(() => {
    useAuthStore.setState(useAuthStore.getInitialState(), true)
  })

  it('brings failures counted while unlimited back below the wipe limit', () => {
    useAuthStore.setState({
      pinLockedUntil: Date.now() + 60_000,
      pinMaxTries: 5,
      pinTries: 12,
      pinTriesPolicy: 'unlimited'
    })

    useAuthStore.getState().setPinTriesPolicy('wipe')

    expect(useAuthStore.getState().pinTries).toBe(4)
    expect(useAuthStore.getState().pinLockedUntil).toBe(0)
  })

  it('keeps the failures when switching to unlimited', () => {
    useAuthStore.setState({ pinMaxTries: 5, pinTries: 3 })

    useAuthStore.getState().setPinTriesPolicy('unlimited')

    expect(useAuthStore.getState().pinTries).toBe(3)
    expect(useAuthStore.getState().pinTriesPolicy).toBe('unlimited')
  })
})

describe('auth store - account password tries', () => {
  afterEach(() => {
    useAuthStore.setState(useAuthStore.getInitialState(), true)
  })

  it('keeps failures and a running lockout across a policy round trip', () => {
    const attempts = {
      'acc-1': { failed: 9, lockedUntil: Date.now() + 60_000 }
    }
    useAuthStore.setState({
      accountPasswordAttempts: attempts,
      accountPasswordTriesPolicy: 'unlimited'
    })

    useAuthStore.getState().setAccountPasswordTriesPolicy('delete')
    useAuthStore.getState().setAccountPasswordMaxTries(3)
    useAuthStore.getState().setAccountPasswordTriesPolicy('unlimited')

    expect(useAuthStore.getState().accountPasswordAttempts).toStrictEqual(
      attempts
    )
  })
})

describe('auth store - setPinMaxTries', () => {
  afterEach(() => {
    useAuthStore.setState(useAuthStore.getInitialState(), true)
  })

  it('leaves one try when the limit drops to the failures already counted', () => {
    useAuthStore.setState({ pinMaxTries: 5, pinTries: 3 })

    useAuthStore.getState().setPinMaxTries(3)

    expect(useAuthStore.getState().pinMaxTries).toBe(3)
    expect(useAuthStore.getState().pinTries).toBe(2)
  })

  it('keeps the failures when the limit stays above them', () => {
    useAuthStore.setState({ pinMaxTries: 5, pinTries: 1 })

    useAuthStore.getState().setPinMaxTries(4)

    expect(useAuthStore.getState().pinTries).toBe(1)
  })

  it('keeps the escalating failures under the unlimited policy', () => {
    useAuthStore.setState({
      pinMaxTries: 5,
      pinTries: 9,
      pinTriesPolicy: 'unlimited'
    })

    useAuthStore.getState().setPinMaxTries(5)

    expect(useAuthStore.getState().pinTries).toBe(9)
  })
})

describe('auth store - persisted state migration', () => {
  it('brings failures persisted at the limit back below it once', () => {
    expect(
      migrateAuthPersistedState({ pinMaxTries: 3, pinTries: 3 }, 0)
    ).toStrictEqual({ pinMaxTries: 3, pinTries: 2 })
  })

  it('keeps failures already below the limit', () => {
    expect(
      migrateAuthPersistedState({ pinMaxTries: 5, pinTries: 2 }, 0)
    ).toStrictEqual({ pinMaxTries: 5, pinTries: 2 })
  })

  it('leaves state from the current version untouched', () => {
    expect(
      migrateAuthPersistedState({ pinMaxTries: 3, pinTries: 3 }, 1)
    ).toStrictEqual({ pinMaxTries: 3, pinTries: 3 })
  })
})
