import { useAuthStore } from '@/store/auth'
import type { Account, UnlockedSecret } from '@/types/models/Account'
import { unlockAccountSecrets } from '@/utils/accountPassword'
import {
  getAccountPasswordGate,
  NO_ATTEMPT,
  recordAccountPasswordFailure
} from '@/utils/accountPasswordAttempts'
import { deleteBitcoinAccount } from '@/utils/deleteBitcoinAccount'
import { getPinLockoutRemainingMs } from '@/utils/pinAttempts'

type AccountPasswordSubmitResult =
  | { kind: 'unlocked'; secrets: UnlockedSecret[] }
  | { kind: 'wrong'; left?: number }
  | { kind: 'locked'; remainingMs: number }
  | { kind: 'deleted' }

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
  const {
    accountPasswordAttempts,
    accountPasswordMaxTries,
    accountPasswordTriesPolicy,
    setAccountPasswordAttempt
  } = useAuthStore.getState()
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

  const failure = recordAccountPasswordFailure(
    attempt,
    accountPasswordTriesPolicy,
    accountPasswordMaxTries,
    nowMs
  )
  if (failure.status === 'delete') {
    setAccountPasswordAttempt(account.id, null)
    await deleteBitcoinAccount(account.id)
    return { kind: 'deleted' }
  }
  setAccountPasswordAttempt(account.id, failure.attempt)
  return { kind: 'wrong', left: failure.left }
}

export { type AccountPasswordSubmitResult, submitAccountPassword }
