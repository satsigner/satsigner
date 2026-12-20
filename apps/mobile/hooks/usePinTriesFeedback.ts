import { useShallow } from 'zustand/react/shallow'

import { COUNTDOWN_TICK_MS } from '@/constants/time'
import { useNow } from '@/hooks/useNow'
import { t } from '@/locales'
import { useAuthStore } from '@/store/auth'
import { error, gray, warning } from '@/styles/colors'
import {
  formatPinLockoutRemaining,
  getPinLockoutRemainingMs,
  normalizeMaxTries,
  toPinAttempts
} from '@/utils/pinAttempts'
import type { PinAttempts } from '@/utils/pinAttempts'

const ERASE_WARNING_TRIES_LEFT = 2

type PinTriesFeedback = {
  feedbackBold: boolean
  feedbackColor: string | undefined
  feedbackText: string
}

function getWarningColor(triesLeft: number) {
  if (triesLeft > ERASE_WARNING_TRIES_LEFT) {
    return gray[200]
  }
  if (triesLeft <= 1) {
    return error
  }
  return warning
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
    feedbackBold: triesLeft <= ERASE_WARNING_TRIES_LEFT,
    feedbackColor: getWarningColor(triesLeft),
    feedbackText: getWarningText(triesLeft, normalizeMaxTries(pinMaxTries))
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
  const nowMs = useNow({ intervalMs: COUNTDOWN_TICK_MS })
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
