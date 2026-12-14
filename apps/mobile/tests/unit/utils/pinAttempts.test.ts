import {
  DEFAULT_PIN_MAX_TRIES,
  PIN_LOCKOUT_BASE_SECONDS,
  PIN_LOCKOUT_FREE_FAILURES,
  PIN_LOCKOUT_MAX_SECONDS
} from '@/config/auth'
import {
  clampPinTries,
  formatPinLockoutRemaining,
  getPinLockoutRemainingMs,
  getPinLockoutSeconds,
  nextPinLockedUntil,
  toPinAttempts
} from '@/utils/pinAttempts'

describe('toPinAttempts', () => {
  it('counts the tries left before the limit', () => {
    expect(toPinAttempts(2, 5)).toStrictEqual({ left: 3, status: 'counting' })
  })

  it('is exhausted once the failures reach the limit', () => {
    expect(toPinAttempts(5, 5)).toStrictEqual({ status: 'exhausted' })
  })

  it('stays exhausted when the limit was lowered below the failures', () => {
    expect(toPinAttempts(4, 3)).toStrictEqual({ status: 'exhausted' })
  })

  it('does not treat NaN or non-positive limits as exhausted', () => {
    expect(toPinAttempts(Number.NaN, 5)).toStrictEqual({
      left: 5,
      status: 'counting'
    })
    expect(toPinAttempts(0, Number.NaN)).toStrictEqual({
      left: DEFAULT_PIN_MAX_TRIES,
      status: 'counting'
    })
    expect(toPinAttempts(0, 0)).toStrictEqual({
      left: DEFAULT_PIN_MAX_TRIES,
      status: 'counting'
    })
  })

  it('is never exhausted under the unlimited policy', () => {
    expect(toPinAttempts(50, 5, 'unlimited')).toStrictEqual({
      failed: 50,
      status: 'unlimited'
    })
  })
})

describe('clampPinTries', () => {
  it('clamps negative and NaN failure counts to 0', () => {
    expect(clampPinTries(-5, 5)).toBe(0)
    expect(clampPinTries(Number.NaN, 5)).toBe(0)
    expect(clampPinTries(10, 5)).toBe(4)
  })
})

describe('getPinLockoutSeconds', () => {
  it('does not lock within the free failures', () => {
    expect(getPinLockoutSeconds(PIN_LOCKOUT_FREE_FAILURES)).toBe(0)
  })

  it('doubles the lock for each failure past the free ones', () => {
    expect(getPinLockoutSeconds(PIN_LOCKOUT_FREE_FAILURES + 1)).toBe(
      PIN_LOCKOUT_BASE_SECONDS
    )
    expect(getPinLockoutSeconds(PIN_LOCKOUT_FREE_FAILURES + 2)).toBe(
      PIN_LOCKOUT_BASE_SECONDS * 2
    )
  })

  it('caps the lock', () => {
    expect(getPinLockoutSeconds(PIN_LOCKOUT_FREE_FAILURES + 100)).toBe(
      PIN_LOCKOUT_MAX_SECONDS
    )
  })

  it('makes guessing every four-digit PIN take over a year', () => {
    const totalSeconds = Array.from({ length: 10_000 }, (_, i) =>
      getPinLockoutSeconds(i + 1)
    ).reduce((sum, seconds) => sum + seconds, 0)
    expect(totalSeconds).toBeGreaterThan(365 * 24 * 3600)
  })
})

describe('nextPinLockedUntil', () => {
  const now = 1_000_000

  it('keeps the current lock when the failure is free', () => {
    expect(nextPinLockedUntil(1, now, 0)).toBe(0)
  })

  it('locks from now for the failure lockout', () => {
    expect(nextPinLockedUntil(PIN_LOCKOUT_FREE_FAILURES + 1, now, 0)).toBe(
      now + PIN_LOCKOUT_BASE_SECONDS * 1000
    )
  })

  it('never shortens a running lock when the clock moved backwards', () => {
    const lockedUntil = now + 10_000_000
    expect(
      nextPinLockedUntil(PIN_LOCKOUT_FREE_FAILURES + 1, now, lockedUntil)
    ).toBe(lockedUntil)
  })
})

describe('pin lockout remaining', () => {
  it('is zero once the lock has passed', () => {
    expect(getPinLockoutRemainingMs(100, 200)).toBe(0)
  })

  it('formats minutes and seconds, rounding up', () => {
    expect(formatPinLockoutRemaining(61_001)).toBe('1:02')
    expect(formatPinLockoutRemaining(500)).toBe('0:01')
  })
})
