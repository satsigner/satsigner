import { t } from '@/locales'
import {
  ArkOperationBusyError,
  ArkSeedInUseError,
  ArkSwapError,
  getArkOffboardErrorMessage,
  getArkSendErrorMessage,
  getArkSwapQuoteErrorMessage,
  getArkSwapStartErrorMessage,
  getArkWalletLoadErrorMessage,
  getArkWalletLoadRetryMessage,
  isArkOutcomeUnknownError
} from '@/utils/arkError'

describe('getArkWalletLoadErrorMessage', () => {
  it('tells the user why a wallet on a seed in use stays closed', () => {
    expect(getArkWalletLoadErrorMessage(new ArkSeedInUseError())).toBe(
      t('ark.error.seedInUse')
    )
  })

  it('names the wallet that runs on the shared seed', () => {
    expect(getArkWalletLoadErrorMessage(new ArkSeedInUseError('Berlin'))).toBe(
      t('ark.error.seedInUseBy', { name: 'Berlin' })
    )
  })

  it('keeps other load errors generic', () => {
    expect(getArkWalletLoadErrorMessage(new Error('esplora timeout'))).toBe(
      t('ark.error.walletLoad')
    )
  })
})

describe('isArkOutcomeUnknownError', () => {
  it.each([
    'code: \'The service is currently unavailable\', message: "upstream request timeout"',
    'operation timed out',
    'transport error',
    'connection reset by peer'
  ])('treats "%s" as a lost answer', (message) => {
    expect(isArkOutcomeUnknownError(new Error(message))).toBe(true)
  })

  it('treats a refusal as failed', () => {
    expect(isArkOutcomeUnknownError(new Error('vtxo already spent'))).toBe(
      false
    )
  })

  it('knows that nothing was sent while another operation runs', () => {
    expect(isArkOutcomeUnknownError(new ArkOperationBusyError())).toBe(false)
  })
})

describe('getArkOffboardErrorMessage', () => {
  it('does not call an offboard failed when the answer got lost', () => {
    expect(getArkOffboardErrorMessage(new Error('request timeout'))).toBe(
      t('ark.offboard.error.unknownOutcome')
    )
  })

  it('keeps the reason of a refusal', () => {
    expect(getArkOffboardErrorMessage(new Error('dust amount'))).toBe(
      `${t('ark.offboard.error.generic')}: dust amount`
    )
  })
})

describe('getArkSendErrorMessage', () => {
  it('does not call a payment failed when the answer got lost', () => {
    expect(getArkSendErrorMessage(new Error('request timeout'))).toBe(
      t('ark.send.error.unknownOutcome')
    )
  })

  it('keeps the reason of a refusal', () => {
    expect(getArkSendErrorMessage(new Error('dust amount'))).toBe(
      `${t('ark.send.error.generic')}: dust amount`
    )
  })
})

describe('getArkSwapStartErrorMessage', () => {
  it.each(['arkToLightning', 'arkToOnchain'] as const)(
    'does not call a %s swap failed when the answer got lost',
    (route) => {
      expect(
        getArkSwapStartErrorMessage(new Error('request timeout'), route)
      ).toBe(t('ark.swap.error.unknownOutcome'))
    }
  )

  it('calls a swap that sends nothing at its start failed', () => {
    expect(
      getArkSwapStartErrorMessage(new Error('request timeout'), 'onchainToArk')
    ).toBe(`${t('ark.swap.error.generic')}: request timeout`)
  })
})

describe('getArkSwapQuoteErrorMessage', () => {
  it('keeps a reason written for the user', () => {
    expect(
      getArkSwapQuoteErrorMessage(new ArkSwapError('Invoice expired'))
    ).toBe('Invoice expired')
  })

  it('hides technical errors of the wallet library', () => {
    expect(
      getArkSwapQuoteErrorMessage(
        new Error('Exception.Inner: transport error: tcp connect error')
      )
    ).toBe(t('ark.swap.quote.error'))
  })
})

describe('getArkWalletLoadRetryMessage', () => {
  it('offers another try after a failed load', () => {
    expect(getArkWalletLoadRetryMessage(new Error('esplora timeout'))).toBe(
      t('ark.error.walletLoadRetry')
    )
  })

  it('offers no other try for a seed in use', () => {
    const error = new ArkSeedInUseError('Berlin')
    expect(getArkWalletLoadRetryMessage(error)).toBe(error.message)
  })
})
