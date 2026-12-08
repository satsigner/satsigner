import { DEFAULT_PIN_MAX_TRIES } from '@/config/auth'

type PinAttempts =
  | { status: 'counting'; left: number }
  | { status: 'exhausted' }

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
 */
function toPinAttempts(failed: number, maxTries: number): PinAttempts {
  const safeMax = normalizeMaxTries(maxTries)
  const safeFailed = normalizeFailed(failed)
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

export { clampPinTries, normalizeMaxTries, type PinAttempts, toPinAttempts }
