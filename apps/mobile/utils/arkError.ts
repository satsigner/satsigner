import { t } from '@/locales'

// Thrown before an Ark wallet operation starts, while the same operation is
// still running for the account. Nothing was sent, so it is safe to retry.
export class ArkOperationBusyError extends Error {
  name = 'ArkOperationBusyError'

  constructor() {
    super(t('ark.error.operationStillRunning'))
  }
}

// Thrown before opening an Ark wallet whose seed another wallet already uses on
// the same Ark server. Both would act on the same VTXOs.
export class ArkSeedInUseError extends Error {
  name = 'ArkSeedInUseError'

  constructor(holderName?: string) {
    super(
      holderName
        ? t('ark.error.seedInUseBy', { name: holderName })
        : t('ark.error.seedInUse')
    )
  }
}

// Carries a reason written for the user, unlike errors of the wallet library.
export class ArkSwapError extends Error {
  name = 'ArkSwapError'
}

// The wallet library only passes the text of gRPC and network errors on.
const LOST_ANSWER_PATTERN =
  /timeout|timed out|deadline|currently unavailable|transport error|connection (?:reset|closed)/i

// True when the server may have carried out the request although its answer
// never arrived, so the operation must not be reported as failed.
export function isArkOutcomeUnknownError(error: Error): boolean {
  if (error instanceof ArkOperationBusyError) {
    return false
  }
  return LOST_ANSWER_PATTERN.test(error.message)
}

export function getArkOffboardErrorMessage(error: Error): string {
  if (isArkOutcomeUnknownError(error)) {
    return t('ark.offboard.error.unknownOutcome')
  }
  return `${t('ark.offboard.error.generic')}: ${error.message}`
}

export function getArkSwapQuoteErrorMessage(error: Error): string {
  if (error instanceof ArkSwapError || error instanceof ArkSeedInUseError) {
    return error.message
  }
  return t('ark.swap.quote.error')
}

export function getArkWalletLoadErrorMessage(error: Error): string {
  if (error instanceof ArkSeedInUseError) {
    return error.message
  }
  return t('ark.error.walletLoad')
}

export function getArkWalletLoadRetryMessage(error: Error): string {
  if (error instanceof ArkSeedInUseError) {
    return error.message
  }
  return t('ark.error.walletLoadRetry')
}
