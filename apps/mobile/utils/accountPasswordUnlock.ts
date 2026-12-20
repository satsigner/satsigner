import { useAuthStore } from '@/store/auth'
import type { Account, UnlockedSecret } from '@/types/models/Account'
import { unlockAccountSecrets } from '@/utils/accountPassword'
import {
  getAccountPasswordGate,
  NO_ATTEMPT,
  recordAccountPasswordFailure
} from '@/utils/accountPasswordAttempts'
import { unlockAccountVaultFlow } from '@/utils/accountPasswordFlow'
import { deleteBitcoinAccount } from '@/utils/deleteBitcoinAccount'

type AccountPasswordRejection =
  | { kind: 'wrong'; left?: number }
  | { kind: 'locked'; lockedUntil: number }
  | { kind: 'deleted' }

type AccountPasswordCheckResult<T> =
  | { kind: 'passed'; value: T }
  | AccountPasswordRejection

type AccountPasswordSubmitResult =
  | { kind: 'unlocked'; secrets: UnlockedSecret[] }
  | AccountPasswordRejection

type AccountVaultUnlockResult =
  | { kind: 'unlocked'; account: Account }
  | AccountPasswordRejection
  | { kind: 'failed' }

// The wrong password that starts a lockout already reports it, so the user
// learns about the wait before trying again.
async function handlePasswordFailure(
  accountId: string,
  nowMs: number
): Promise<AccountPasswordRejection> {
  const {
    accountPasswordAttempts,
    accountPasswordMaxTries,
    accountPasswordTriesPolicy,
    setAccountPasswordAttempt
  } = useAuthStore.getState()
  const attempt = accountPasswordAttempts[accountId] ?? NO_ATTEMPT
  const failure = recordAccountPasswordFailure(
    attempt,
    accountPasswordTriesPolicy,
    accountPasswordMaxTries,
    nowMs
  )
  if (failure.status === 'delete') {
    setAccountPasswordAttempt(accountId, null)
    await deleteBitcoinAccount(accountId)
    return { kind: 'deleted' }
  }
  setAccountPasswordAttempt(accountId, failure.attempt)
  if (getAccountPasswordGate(failure.attempt, nowMs) === 'locked') {
    return { kind: 'locked', lockedUntil: failure.attempt.lockedUntil }
  }
  return { kind: 'wrong', left: failure.left }
}

/**
 * Runs a check of an account password and keeps the tries; the check
 * resolves null on a wrong password. A running lockout refuses the try
 * before any key is derived. Reaching the limit under the delete policy
 * deletes the account; otherwise nothing is ever deleted.
 */
async function checkAccountPassword<T>(
  accountId: string,
  check: () => Promise<T | null>,
  nowMs: number = Date.now()
): Promise<AccountPasswordCheckResult<T>> {
  const { accountPasswordAttempts, setAccountPasswordAttempt } =
    useAuthStore.getState()
  const attempt = accountPasswordAttempts[accountId] ?? NO_ATTEMPT

  if (getAccountPasswordGate(attempt, nowMs) === 'locked') {
    return { kind: 'locked', lockedUntil: attempt.lockedUntil }
  }

  const value = await check()
  if (value !== null) {
    setAccountPasswordAttempt(accountId, null)
    return { kind: 'passed', value }
  }

  return handlePasswordFailure(accountId, nowMs)
}

async function submitAccountPassword(
  account: Pick<Account, 'id' | 'keys'>,
  password: string,
  nowMs: number = Date.now()
): Promise<AccountPasswordSubmitResult> {
  const result = await checkAccountPassword(
    account.id,
    () => unlockAccountSecrets(account, password),
    nowMs
  )
  if (result.kind !== 'passed') {
    return result
  }
  return { kind: 'unlocked', secrets: result.value }
}

/**
 * Unlocks a password-protected account's full vault (keys + SQLite locked_data)
 * into memory, applying the same backoff lockout and optional erase policy.
 */
async function submitAccountVaultUnlock(
  accountId: string,
  password: string,
  nowMs: number = Date.now()
): Promise<AccountVaultUnlockResult> {
  const { accountPasswordAttempts, setAccountPasswordAttempt } =
    useAuthStore.getState()
  const attempt = accountPasswordAttempts[accountId] ?? NO_ATTEMPT

  if (getAccountPasswordGate(attempt, nowMs) === 'locked') {
    return { kind: 'locked', lockedUntil: attempt.lockedUntil }
  }

  const outcome = await unlockAccountVaultFlow(accountId, password)
  if (outcome.kind === 'wrongPassword') {
    return handlePasswordFailure(accountId, nowMs)
  }
  if (outcome.kind === 'failed') {
    return { kind: 'failed' }
  }
  setAccountPasswordAttempt(accountId, null)
  return { account: outcome.account, kind: 'unlocked' }
}

export {
  type AccountPasswordRejection,
  type AccountPasswordSubmitResult,
  type AccountVaultUnlockResult,
  checkAccountPassword,
  submitAccountPassword,
  submitAccountVaultUnlock
}
