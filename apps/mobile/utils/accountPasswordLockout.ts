import { t } from '@/locales'
import {
  formatPinLockoutRemaining,
  getPinLockoutRemainingMs
} from '@/utils/pinAttempts'

/** What a password prompt says during a lockout, or nothing once it is over. */
function getAccountPasswordLockedMessage(lockedUntil: number, nowMs: number) {
  const remainingMs = getPinLockoutRemainingMs(lockedUntil, nowMs)
  if (remainingMs === 0) {
    return ''
  }
  return t('accountPassword.prompt.locked', {
    time: formatPinLockoutRemaining(remainingMs)
  })
}

export { getAccountPasswordLockedMessage }
