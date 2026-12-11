import { useShallow } from 'zustand/react/shallow'

import { useNow } from '@/hooks/useNow'
import { t } from '@/locales'
import { useAuthStore } from '@/store/auth'
import { error, gray, warning } from '@/styles/colors'
import {
  formatPinLockoutRemaining,
  getPinLockoutRemainingMs,
  toPinAttempts
} from '@/utils/pinAttempts'
import type { PinAttempts } from '@/utils/pinAttempts'

const ERASE_WARNING_TRIES_LEFT = 2
const LOCKOUT_TICK_MS = 1000

type PinTriesFeedback = {
  feedbackBold: boolean
  feedbackColor: string | undefined
  feedbackText: string
}

function getWarningColor(triesLeft: number) {
  if (triesLeft > ERASE_WARNING_TRIES_LEFT) {
    return gray[200]
  }
  if (triesLeft === 1) {
    return error
  }
  if (triesLeft === ERASE_WARNING_TRIES_LEFT) {
    return warning
  }
  return undefined
}

function getWarningText(triesLeft: number, pinMaxTries: number) {
  if (triesLeft >= pinMaxTries) {
    return ''
  }
  const triesLeftText = t('auth.triesLeft', { count: triesLeft })
  if (triesLeft > ERASE_WARNING_TRIES_LEFT) {
    return triesLeftText
  }
  return `${triesLeftText}\n${t('auth.warningKeysErase')}`
}

function getWipeFeedback(
  attempts: PinAttempts,
  pinMaxTries: number
): PinTriesFeedback {
  const triesLeft = attempts.status === 'counting' ? attempts.left : 0
  return {
    feedbackBold: triesLeft <= ERASE_WARNING_TRIES_LEFT && triesLeft > 0,
    feedbackColor: getWarningColor(triesLeft),
    feedbackText: getWarningText(triesLeft, pinMaxTries)
  }
}

function getLockoutFeedback(remainingMs: number): PinTriesFeedback {
  return {
    feedbackBold: true,
    feedbackColor: warning,
    feedbackText: t('auth.pinLockedFor', {
      time: formatPinLockoutRemaining(remainingMs)
    })
  }
}

/**
 * Feedback for every PIN prompt: each one counts against the same persisted
 * tries, so each must warn before the last one, or show the lockout.
 */
export function usePinTriesFeedback() {
  const [pinTries, pinMaxTries, pinTriesPolicy, pinLockedUntil] = useAuthStore(
    useShallow((state) => [
      state.pinTries,
      state.pinMaxTries,
      state.pinTriesPolicy,
      state.pinLockedUntil
    ])
  )
  const nowMs = useNow(LOCKOUT_TICK_MS)
  const remainingMs = getPinLockoutRemainingMs(pinLockedUntil, nowMs)
  if (remainingMs > 0) {
    return { ...getLockoutFeedback(remainingMs), disabled: true }
  }
  const attempts = toPinAttempts(pinTries, pinMaxTries, pinTriesPolicy)
  if (attempts.status === 'unlimited') {
    return {
      disabled: false,
      feedbackBold: false,
      feedbackColor: gray[200],
      feedbackText: ''
    }
  }
  return { ...getWipeFeedback(attempts, pinMaxTries), disabled: false }
}
