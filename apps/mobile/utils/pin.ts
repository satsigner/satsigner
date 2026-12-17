import {
  APP_PASSWORD_MAX_LENGTH,
  APP_PASSWORD_MIN_LENGTH,
  AUTH_MODE_KEY,
  DURESS_PIN_KEY,
  PIN_KEY,
  PIN_LENGTH_KEY,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  PIN_SIZE,
  RANDOM_PIN_BYTE_LENGTH,
  SALT_KEY,
  SALT_KEY_DURESS
} from '@/config/auth'
import { getItem, setItem } from '@/storage/encrypted'
import { generateSalt, pbkdf2Encrypt, randomKey } from '@/utils/crypto'
import { getSessionPinDigest } from '@/utils/pinSession'

type AuthMode = 'pin' | 'password'
type PinType = typeof PIN_KEY | typeof DURESS_PIN_KEY

function isAuthMode(value: unknown): value is AuthMode {
  return value === 'pin' || value === 'password'
}

function isValidAppPassword(value: string): boolean {
  return (
    value.length >= APP_PASSWORD_MIN_LENGTH &&
    value.length <= APP_PASSWORD_MAX_LENGTH
  )
}

/**
 * App passwords are normalized before checking or deriving, so the same
 * characters typed on different keyboards make the same key.
 */
function normalizeAppPassword(password: string): string {
  return password.normalize('NFKC')
}

async function getStoredAuthMode(): Promise<AuthMode | null> {
  const stored = await getItem(AUTH_MODE_KEY)
  if (!isAuthMode(stored)) {
    return null
  }
  return stored
}

async function setPin(pin: string, pinType: PinType = PIN_KEY) {
  const salt = await generateSalt()
  const hashedPin = await pbkdf2Encrypt(pin, salt)
  const saltKey = pinType === DURESS_PIN_KEY ? SALT_KEY_DURESS : SALT_KEY
  const pinKey = pinType === DURESS_PIN_KEY ? DURESS_PIN_KEY : PIN_KEY
  await setItem(saltKey, salt)
  await setItem(pinKey, hashedPin)
  return hashedPin
}

async function getPin(pinType: PinType = PIN_KEY): Promise<string> {
  if (pinType === PIN_KEY) {
    const sessionDigest = getSessionPinDigest()
    if (sessionDigest) {
      return sessionDigest
    }
  }
  const pin = await getItem(pinType)
  if (pin === null) {
    throw new Error('PIN unavailable')
  }
  return pin
}

/**
 * Returns stored PIN-derived key material. In development only, seeds a
 * random ephemeral key when none exists so sample/diagnostic wallets can
 * encrypt without completing set-PIN. Never uses a hardcoded PIN.
 */
async function ensurePin(): Promise<string> {
  try {
    return await getPin()
  } catch {
    if (!__DEV__) {
      throw new Error('PIN unavailable')
    }
    return setPin(await randomKey(RANDOM_PIN_BYTE_LENGTH))
  }
}

function emptyPin(length: number = PIN_SIZE): string[] {
  return Array.from<string>({ length }).fill('')
}

function clampPinLength(length: number): number {
  if (!Number.isInteger(length)) {
    return PIN_SIZE
  }
  return Math.min(PIN_MAX_LENGTH, Math.max(PIN_MIN_LENGTH, length))
}

/** Null when no length was stored. Callers must not assume the default length. */
async function getStoredPinLength(): Promise<number | null> {
  const stored = await getItem(PIN_LENGTH_KEY)
  if (!stored) {
    return null
  }
  const length = Number(stored)
  if (!Number.isInteger(length)) {
    return null
  }
  return clampPinLength(length)
}

async function hasDuressPin(): Promise<boolean> {
  return (await getItem(DURESS_PIN_KEY)) !== null
}

function getPinCursorIndex(pin: string[]): number {
  const firstEmptyIndex = pin.indexOf('')
  return firstEmptyIndex === -1 ? pin.length : firstEmptyIndex
}

function isPinFilled(pin: string[]): boolean {
  return pin.length >= PIN_MIN_LENGTH && !pin.includes('')
}

function fillPinDigit(pin: string[], digit: string): string[] {
  const index = pin.indexOf('')
  if (index === -1) {
    return pin
  }
  const newPin = [...pin]
  newPin[index] = digit
  return newPin
}

function deletePinDigit(pin: string[]): string[] {
  const indexToClear = getPinCursorIndex(pin) - 1
  if (indexToClear < 0) {
    return pin
  }
  const newPin = [...pin]
  newPin[indexToClear] = ''
  return newPin
}

export {
  type AuthMode,
  clampPinLength,
  deletePinDigit,
  emptyPin,
  ensurePin,
  fillPinDigit,
  getPin,
  getPinCursorIndex,
  getStoredAuthMode,
  getStoredPinLength,
  hasDuressPin,
  isAuthMode,
  isPinFilled,
  isValidAppPassword,
  normalizeAppPassword
}
