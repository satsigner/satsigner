import { DUST_LIMIT } from '@/constants/btc'
import { TARGET_BLOCK_TIME_SECONDS } from '@/constants/consensus'
import {
  MINUTES_PER_HOUR,
  SECONDS_PER_DAY,
  SECONDS_PER_HOUR,
  SECONDS_PER_MINUTE
} from '@/constants/time'
import { t } from '@/locales'

export type ArkBoardValidationReason =
  | 'invalidAmount'
  | 'belowMinimum'
  | 'insufficientFunds'

export type ArkBoardValidation =
  | { valid: true }
  | { valid: false; reason: ArkBoardValidationReason }

type ValidateBoardAmountArgs = {
  amountSats: number
  availableSats: number
  minBoardAmountSats?: number
}

export function validateBoardAmount({
  amountSats,
  availableSats,
  minBoardAmountSats
}: ValidateBoardAmountArgs): ArkBoardValidation {
  if (!Number.isInteger(amountSats) || amountSats <= 0) {
    return { reason: 'invalidAmount', valid: false }
  }
  if (minBoardAmountSats !== undefined && amountSats < minBoardAmountSats) {
    return { reason: 'belowMinimum', valid: false }
  }
  if (amountSats > availableSats) {
    return { reason: 'insufficientFunds', valid: false }
  }
  return { valid: true }
}

export type ArkAutoBoardStatus =
  | 'loading'
  | 'waitingForFunds'
  | 'waitingConfirmation'
  | 'belowMinimum'
  | 'readyToBoard'
  | 'boarding'
  | 'failed'

type ArkAutoBoardState = {
  confirmedSats: number
  pendingSats: number
  minBoardAmountSats: number | undefined
  isBoarding: boolean
  boardFailed: boolean
}

export function getArkMinBoardAmount(
  minBoardAmountSats: number | undefined
): number | undefined {
  if (minBoardAmountSats === undefined) {
    return undefined
  }
  return Math.max(DUST_LIMIT, minBoardAmountSats)
}

export type ArkBoardEta =
  | { unit: 'minutes'; count: number }
  | { unit: 'hours'; count: number }
  | { unit: 'hoursMinutes'; hours: number; minutes: number }
  | { unit: 'days'; count: number }

export function getArkBoardEta(confirmations: number): ArkBoardEta | undefined {
  if (!Number.isFinite(confirmations) || confirmations <= 0) {
    return undefined
  }
  const seconds = confirmations * TARGET_BLOCK_TIME_SECONDS
  if (seconds >= SECONDS_PER_DAY) {
    return { count: Math.round(seconds / SECONDS_PER_DAY), unit: 'days' }
  }
  const totalMinutes = Math.round(seconds / SECONDS_PER_MINUTE)
  if (seconds >= SECONDS_PER_HOUR) {
    const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR)
    const minutes = totalMinutes % MINUTES_PER_HOUR
    if (minutes === 0) {
      return { count: hours, unit: 'hours' }
    }
    return { hours, minutes, unit: 'hoursMinutes' }
  }
  return { count: totalMinutes, unit: 'minutes' }
}

export function formatArkBoardEta(confirmations: number): string | undefined {
  const eta = getArkBoardEta(confirmations)
  if (!eta) {
    return undefined
  }
  switch (eta.unit) {
    case 'minutes': {
      return t('ark.board.eta.minutes', { count: eta.count })
    }
    case 'hours': {
      return t('ark.board.eta.hours', { count: eta.count })
    }
    case 'hoursMinutes': {
      return t('ark.board.eta.hoursMinutes', {
        hours: eta.hours,
        minutes: eta.minutes
      })
    }
    case 'days': {
      return t('ark.board.eta.days', { count: eta.count })
    }
    default: {
      const unreachable: never = eta
      return unreachable
    }
  }
}

export function formatArkBoardConfirmationsTime(
  confirmations: number | undefined
): string | undefined {
  if (confirmations === undefined) {
    return undefined
  }
  const eta = formatArkBoardEta(confirmations)
  if (!eta) {
    return undefined
  }
  return t('ark.board.confirmationsWithEta', { count: confirmations, eta })
}

export function formatPendingBoardMessage(time: string | undefined) {
  return time
    ? t('ark.board.pendingConfirmationsWithTime', { time })
    : t('ark.board.pendingConfirmations')
}

export function getArkAutoBoardStatus({
  confirmedSats,
  pendingSats,
  minBoardAmountSats,
  isBoarding,
  boardFailed
}: ArkAutoBoardState): ArkAutoBoardStatus {
  if (boardFailed) {
    return 'failed'
  }
  if (isBoarding) {
    return 'boarding'
  }
  const minAmountSats = getArkMinBoardAmount(minBoardAmountSats)
  if (minAmountSats === undefined) {
    return 'loading'
  }
  if (confirmedSats >= minAmountSats) {
    return 'readyToBoard'
  }
  if (pendingSats > 0) {
    return 'waitingConfirmation'
  }
  if (confirmedSats > 0) {
    return 'belowMinimum'
  }
  return 'waitingForFunds'
}
