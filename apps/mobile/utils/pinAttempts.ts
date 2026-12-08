import {
  DEFAULT_PIN_MAX_TRIES,
  PIN_LOCKOUT_BASE_SECONDS,
  PIN_LOCKOUT_FREE_FAILURES,
  PIN_LOCKOUT_MAX_SECONDS
} from '@/config/auth'

const MS_PER_SECOND = 1000

type PinTriesPolicy = 'wipe' | 'unlimited'

type PinAttempts =
  | { status: 'counting'; left: number }
  | { status: 'exhausted' }
  | { status: 'unlimited'; failed: number }

function normalizeFailed(failed: number): number {
  if (!Number.isFinite(failed) || failed < 0) {
    return 0
  }
  return Math.floor(failed)
}

function normalizeMaxTries(maxTries: number): number {
  if (!Number.isFinite(maxTries) || maxTries < 1) {
    return DEFAULT_PIN_MAX_TRIES
  }
  return Math.floor(maxTries)
}

/**
 * Remaining PIN tries from the persisted failure counter. Once exhausted, a
 * PIN entry only retries the wipe: no PIN may be checked after the last try.
 * Under the unlimited policy nothing is ever exhausted; the lockout below
 * slows guessing instead.
 */
function toPinAttempts(
  failed: number,
  maxTries: number,
  policy: PinTriesPolicy = 'wipe'
): PinAttempts {
  const safeFailed = normalizeFailed(failed)
  if (policy === 'unlimited') {
    return { failed: safeFailed, status: 'unlimited' }
  }
  const safeMax = normalizeMaxTries(maxTries)
  const left = safeMax - safeFailed
  return left > 0 ? { left, status: 'counting' } : { status: 'exhausted' }
}

/**
 * Failures counted against a limit, kept below it: reaching the limit wipes
 * the wallet before any PIN is checked, so the correct PIN would wipe too.
 */
function clampPinTries(failed: number, maxTries: number): number {
  const safeMax = normalizeMaxTries(maxTries)
  const safeFailed = normalizeFailed(failed)
  return Math.min(safeFailed, Math.max(0, safeMax - 1))
}

/** Seconds the pad stays locked after `failed` wrong PINs in a row. */
function getPinLockoutSeconds(failed: number): number {
  const lockedFailures = failed - PIN_LOCKOUT_FREE_FAILURES
  if (lockedFailures <= 0) {
    return 0
  }
  const seconds = PIN_LOCKOUT_BASE_SECONDS * 2 ** (lockedFailures - 1)
  return Math.min(PIN_LOCKOUT_MAX_SECONDS, seconds)
}

/** When the pad unlocks after a wrong PIN. A running lock is never shortened. */
function nextPinLockedUntil(
  failed: number,
  nowMs: number,
  currentLockedUntil: number
): number {
  const lockoutMs = getPinLockoutSeconds(failed) * MS_PER_SECOND
  if (lockoutMs === 0) {
    return currentLockedUntil
  }
  return Math.max(currentLockedUntil, nowMs + lockoutMs)
}

function getPinLockoutRemainingMs(lockedUntil: number, nowMs: number): number {
  return Math.max(0, lockedUntil - nowMs)
}

/** `m:ss`, rounded up so the pad never shows 0:00 while still locked. */
function formatPinLockoutRemaining(remainingMs: number): string {
  const totalSeconds = Math.ceil(remainingMs / MS_PER_SECOND)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export {
  clampPinTries,
  formatPinLockoutRemaining,
  getPinLockoutRemainingMs,
  getPinLockoutSeconds,
  nextPinLockedUntil,
  normalizeMaxTries,
  type PinAttempts,
  type PinTriesPolicy,
  toPinAttempts
}
