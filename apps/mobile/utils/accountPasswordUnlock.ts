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
import { getPinLockoutRemainingMs } from '@/utils/pinAttempts'

type AccountPasswordSubmitResult =
  | { kind: 'unlocked'; secrets: UnlockedSecret[] }
  | { kind: 'wrong'; left?: number }
  | { kind: 'locked'; remainingMs: number }
  | { kind: 'deleted' }

type AccountVaultUnlockResult =
  | { kind: 'unlocked'; account: Account }
  | { kind: 'wrong'; left?: number }
  | { kind: 'locked'; remainingMs: number }
  | { kind: 'deleted' }

async function handlePasswordFailure(
  accountId: string,
  nowMs: number
): Promise<{ kind: 'wrong'; left?: number } | { kind: 'deleted' }> {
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
  return { kind: 'wrong', left: failure.left }
}

/**
 * Checks an account password and keeps the tries. A running lockout refuses
 * the try before any key is derived. Reaching the limit under the delete
 * policy deletes the account; otherwise nothing is ever deleted.
 */
async function submitAccountPassword(
  account: Pick<Account, 'id' | 'keys'>,
  password: string,
  nowMs: number = Date.now()
): Promise<AccountPasswordSubmitResult> {
  const { accountPasswordAttempts, setAccountPasswordAttempt } =
    useAuthStore.getState()
  const attempt = accountPasswordAttempts[account.id] ?? NO_ATTEMPT

  if (getAccountPasswordGate(attempt, nowMs) === 'locked') {
    return {
      kind: 'locked',
      remainingMs: getPinLockoutRemainingMs(attempt.lockedUntil, nowMs)
    }
  }

  const secrets = await unlockAccountSecrets(account, password)
  if (secrets) {
    setAccountPasswordAttempt(account.id, null)
    return { kind: 'unlocked', secrets }
  }

  return handlePasswordFailure(account.id, nowMs)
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
    return {
      kind: 'locked',
      remainingMs: getPinLockoutRemainingMs(attempt.lockedUntil, nowMs)
    }
  }

  const account = await unlockAccountVaultFlow(accountId, password)
  if (account) {
    setAccountPasswordAttempt(accountId, null)
    return { account, kind: 'unlocked' }
  }

  return handlePasswordFailure(accountId, nowMs)
}

export {
  type AccountPasswordSubmitResult,
  type AccountVaultUnlockResult,
  submitAccountPassword,
  submitAccountVaultUnlock
}
