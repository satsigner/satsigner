import {
  getPinLockoutRemainingMs,
  nextPinLockedUntil
} from '@/utils/pinAttempts'

type AccountPasswordTriesPolicy = 'unlimited' | 'delete'

type AccountPasswordAttempt = {
  failed: number
  lockedUntil: number
}

type AccountPasswordGate = 'open' | 'locked'

type AccountPasswordFailure =
  | { status: 'retry'; attempt: AccountPasswordAttempt; left?: number }
  | { status: 'delete' }

const NO_ATTEMPT: AccountPasswordAttempt = { failed: 0, lockedUntil: 0 }

function getAccountPasswordGate(
  attempt: AccountPasswordAttempt,
  nowMs: number
): AccountPasswordGate {
  return getPinLockoutRemainingMs(attempt.lockedUntil, nowMs) > 0
    ? 'locked'
    : 'open'
}

/**
 * The next state after a wrong password. Under the delete policy the
 * account is deleted at the limit, so no lockout runs; otherwise wrong
 * passwords past the free ones lock the prompt like the PIN pad does.
 */
function recordAccountPasswordFailure(
  attempt: AccountPasswordAttempt,
  policy: AccountPasswordTriesPolicy,
  maxTries: number,
  nowMs: number
): AccountPasswordFailure {
  const failed = attempt.failed + 1
  if (policy === 'delete') {
    if (failed >= maxTries) {
      return { status: 'delete' }
    }
    return {
      attempt: { failed, lockedUntil: 0 },
      left: maxTries - failed,
      status: 'retry'
    }
  }
  return {
    attempt: {
      failed,
      lockedUntil: nextPinLockedUntil(failed, nowMs, attempt.lockedUntil)
    },
    status: 'retry'
  }
}

export {
  type AccountPasswordAttempt,
  type AccountPasswordFailure,
  type AccountPasswordGate,
  type AccountPasswordTriesPolicy,
  getAccountPasswordGate,
  NO_ATTEMPT,
  recordAccountPasswordFailure
}
