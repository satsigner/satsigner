import { useAuthStore } from '@/store/auth'
import { getPinLockoutRemainingMs, toPinAttempts } from '@/utils/pinAttempts'
import type { PinAttempts } from '@/utils/pinAttempts'

type PinGate = 'open' | 'locked' | 'exhausted'

/**
 * Whether a PIN entered now may be checked. Exhausted tries only retry the
 * wipe; a running lockout rejects the entry before any PIN is derived, so
 * the delay cannot be skipped by typing faster.
 */
function getPinGate(nowMs: number = Date.now()): PinGate {
  const { pinLockedUntil, pinMaxTries, pinTries, pinTriesPolicy } =
    useAuthStore.getState()
  if (
    toPinAttempts(pinTries, pinMaxTries, pinTriesPolicy).status === 'exhausted'
  ) {
    return 'exhausted'
  }
  if (getPinLockoutRemainingMs(pinLockedUntil, nowMs) > 0) {
    return 'locked'
  }
  return 'open'
}

function isPinAttemptsExhausted(attempts: PinAttempts): boolean {
  return attempts.status === 'exhausted'
}

export { getPinGate, isPinAttemptsExhausted, type PinGate }
