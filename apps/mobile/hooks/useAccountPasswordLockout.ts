import { COUNTDOWN_TICK_MS } from '@/constants/time'
import { useNow } from '@/hooks/useNow'
import { useAuthStore } from '@/store/auth'
import { getAccountPasswordLockedMessage } from '@/utils/accountPasswordLockout'

/**
 * The running password lockout of an account, counting down. `sinceMs` is
 * the latest time the caller already knows of, such as when it submitted:
 * the clock only ticks during a lockout, so its last reading can be older.
 */
function useAccountPasswordLockout(
  accountId: string | undefined,
  sinceMs: number
) {
  const lockedUntil = useAuthStore((state) =>
    accountId === undefined
      ? undefined
      : state.accountPasswordAttempts[accountId]?.lockedUntil
  )
  const tickMs = useNow({
    enabled: lockedUntil !== undefined,
    intervalMs: COUNTDOWN_TICK_MS,
    until: lockedUntil
  })
  const message =
    lockedUntil === undefined
      ? ''
      : getAccountPasswordLockedMessage(lockedUntil, Math.max(tickMs, sinceMs))
  return { locked: message !== '', message }
}

export { useAccountPasswordLockout }
