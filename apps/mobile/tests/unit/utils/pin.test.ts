import {
  APP_PASSWORD_MAX_LENGTH,
  APP_PASSWORD_MIN_LENGTH,
  DURESS_PIN_KEY
} from '@/config/auth'
import { deleteItem, setItem } from '@/storage/encrypted'
import {
  clampPinLength,
  deletePinDigit,
  emptyPin,
  fillPinDigit,
  getPinCursorIndex,
  hasDuressPin,
  isPinFilled,
  isValidAppPassword,
  normalizeAppPassword
} from '@/utils/pin'

describe('pin utils', () => {
  describe('fillPinDigit', () => {
    it('fills the first empty cell', () => {
      expect(fillPinDigit(['', '', '', ''], '1')).toStrictEqual([
        '1',
        '',
        '',
        ''
      ])
      expect(fillPinDigit(['1', '', '', ''], '2')).toStrictEqual([
        '1',
        '2',
        '',
        ''
      ])
      expect(fillPinDigit(['1', '2', '3', ''], '4')).toStrictEqual([
        '1',
        '2',
        '3',
        '4'
      ])
    })

    it('is a no-op when the pin is full', () => {
      const pin = ['1', '2', '3', '4']
      expect(fillPinDigit(pin, '5')).toBe(pin)
    })

    it('does not mutate the input array', () => {
      const pin = ['', '', '', '']
      fillPinDigit(pin, '1')
      expect(pin).toStrictEqual(['', '', '', ''])
    })

    it('never skips cells when presses are chained as functional updates', () => {
      // Regression test for the auth screen bug where rapid presses were
      // applied to a stale pin snapshot, leaving gaps like ['1', '', '1', '1'].
      // Chaining each press on the previous result models how React resolves
      // queued functional updaters within a single batch.
      let pin = emptyPin()
      for (const digit of ['1', '1', '1', '1']) {
        pin = fillPinDigit(pin, digit)
      }
      expect(pin).toStrictEqual(['1', '1', '1', '1'])
      expect(pin.join('')).toBe('1111')
    })

    it('keeps digits contiguous regardless of press count', () => {
      let pin = emptyPin()
      pin = fillPinDigit(pin, '1')
      pin = fillPinDigit(pin, '2')
      expect(pin).toStrictEqual(['1', '2', '', ''])
      expect(getPinCursorIndex(pin)).toBe(2)
    })
  })

  describe('deletePinDigit', () => {
    it('clears the last filled cell', () => {
      expect(deletePinDigit(['1', '2', '', ''])).toStrictEqual([
        '1',
        '',
        '',
        ''
      ])
      expect(deletePinDigit(['1', '2', '3', '4'])).toStrictEqual([
        '1',
        '2',
        '3',
        ''
      ])
    })

    it('is a no-op when the pin is empty', () => {
      const pin = ['', '', '', '']
      expect(deletePinDigit(pin)).toBe(pin)
    })

    it('undoes a fill', () => {
      const pin = fillPinDigit(emptyPin(), '7')
      expect(deletePinDigit(pin)).toStrictEqual(emptyPin())
    })
  })

  describe('getPinCursorIndex', () => {
    it('returns the first empty index', () => {
      expect(getPinCursorIndex(['', '', '', ''])).toBe(0)
      expect(getPinCursorIndex(['1', '', '', ''])).toBe(1)
      expect(getPinCursorIndex(['1', '2', '3', ''])).toBe(3)
    })

    it('returns the pin length when full', () => {
      expect(getPinCursorIndex(['1', '2', '3', '4'])).toBe(4)
    })
  })

  describe('isPinFilled', () => {
    it('detects a full pin', () => {
      expect(isPinFilled(['1', '2', '3', '4'])).toBe(true)
      expect(isPinFilled(['1', '2', '3', ''])).toBe(false)
      expect(isPinFilled(['', '', '', ''])).toBe(false)
    })
  })
})

describe('emptyPin with explicit length', () => {
  it('creates arrays of the requested length', () => {
    expect(emptyPin(4)).toStrictEqual(['', '', '', ''])
    expect(emptyPin(8)).toStrictEqual(Array.from({ length: 8 }).fill(''))
  })

  it('defaults to the legacy PIN size', () => {
    expect(emptyPin()).toHaveLength(4)
  })
})

describe('clampPinLength', () => {
  it('keeps lengths inside [4, 8]', () => {
    expect(clampPinLength(4)).toBe(4)
    expect(clampPinLength(6)).toBe(6)
    expect(clampPinLength(8)).toBe(8)
  })

  it('clamps out-of-range and invalid values to bounds/default', () => {
    expect(clampPinLength(1)).toBe(4)
    expect(clampPinLength(99)).toBe(8)
    expect(clampPinLength(Number.NaN)).toBe(4)
    expect(clampPinLength(5.5)).toBe(4)
  })
})

describe('isValidAppPassword', () => {
  it('accepts passwords inside the length bounds', () => {
    expect(isValidAppPassword('a'.repeat(APP_PASSWORD_MIN_LENGTH))).toBe(true)
    expect(isValidAppPassword('a'.repeat(APP_PASSWORD_MAX_LENGTH))).toBe(true)
  })

  it('rejects passwords outside the length bounds', () => {
    expect(isValidAppPassword('')).toBe(false)
    expect(isValidAppPassword('a'.repeat(APP_PASSWORD_MIN_LENGTH - 1))).toBe(
      false
    )
    expect(isValidAppPassword('a'.repeat(APP_PASSWORD_MAX_LENGTH + 1))).toBe(
      false
    )
  })
})

describe('normalizeAppPassword', () => {
  it('maps composed and decomposed input to the same password', () => {
    expect(normalizeAppPassword('Café-2024')).toBe(
      normalizeAppPassword('Café-2024')
    )
  })

  it('leaves PIN digits and ASCII passwords unchanged', () => {
    expect(normalizeAppPassword('0123456789')).toBe('0123456789')
    expect(normalizeAppPassword('correct-horse-9')).toBe('correct-horse-9')
  })
})

describe('hasDuressPin', () => {
  afterEach(async () => {
    await deleteItem(DURESS_PIN_KEY)
  })

  it('is false when no duress digest is stored', async () => {
    await expect(hasDuressPin()).resolves.toBe(false)
  })

  it('is true when a duress digest is stored', async () => {
    await setItem(DURESS_PIN_KEY, 'digest')
    await expect(hasDuressPin()).resolves.toBe(true)
  })
})
