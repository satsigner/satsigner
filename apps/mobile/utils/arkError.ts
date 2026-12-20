import { t } from '@/locales'

// Thrown before an Ark wallet operation starts, while the same operation is
// still running for the account. Nothing was sent, so it is safe to retry.
export class ArkOperationBusyError extends Error {
  name = 'ArkOperationBusyError'

  constructor() {
    super(t('ark.error.operationStillRunning'))
  }
}

// Thrown before opening an Ark wallet whose seed another open wallet already
// uses on the same Ark server. Both would act on the same VTXOs.
export class ArkSeedInUseError extends Error {
  name = 'ArkSeedInUseError'

  constructor() {
    super(t('ark.error.seedInUse'))
  }
}

export function getArkWalletLoadErrorMessage(error: Error): string {
  if (error instanceof ArkSeedInUseError) {
    return error.message
  }
  return t('ark.error.walletLoad')
}
