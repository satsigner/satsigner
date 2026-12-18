import { resolveArkPaymentCost } from '@/utils/arkPaymentCost'

describe('resolveArkPaymentCost', () => {
  it('stays idle when no positive amount is set', () => {
    expect(
      resolveArkPaymentCost({
        amountSats: 0,
        debouncedAmountSats: 0,
        feeSats: undefined,
        isBalanceError: false,
        isFeeError: false,
        isFeeFetching: false,
        isFeePlaceholder: false,
        spendableSats: 0
      })
    ).toStrictEqual({
      canConfirm: false,
      exceedsBalance: false,
      feeSats: undefined,
      isEstimating: false,
      status: 'idle',
      totalSats: undefined
    })
  })

  it('stays in estimating without warning while balance has not loaded', () => {
    expect(
      resolveArkPaymentCost({
        amountSats: 5000,
        debouncedAmountSats: 5000,
        feeSats: 50,
        isBalanceError: false,
        isFeeError: false,
        isFeeFetching: false,
        isFeePlaceholder: false,
        spendableSats: undefined
      })
    ).toStrictEqual({
      canConfirm: false,
      exceedsBalance: false,
      feeSats: undefined,
      isEstimating: true,
      status: 'estimating',
      totalSats: undefined
    })
  })

  it('reports balanceUnavailable instead of estimating when the balance failed to load', () => {
    expect(
      resolveArkPaymentCost({
        amountSats: 5000,
        debouncedAmountSats: 5000,
        feeSats: 50,
        isBalanceError: true,
        isFeeError: false,
        isFeeFetching: false,
        isFeePlaceholder: false,
        spendableSats: undefined
      })
    ).toStrictEqual({
      canConfirm: false,
      exceedsBalance: false,
      feeSats: undefined,
      isEstimating: false,
      status: 'balanceUnavailable',
      totalSats: undefined
    })
  })

  it('keeps using the last known balance when a balance refresh fails', () => {
    expect(
      resolveArkPaymentCost({
        amountSats: 5000,
        debouncedAmountSats: 5000,
        feeSats: 50,
        isBalanceError: true,
        isFeeError: false,
        isFeeFetching: false,
        isFeePlaceholder: false,
        spendableSats: 10_000
      })
    ).toStrictEqual({
      canConfirm: true,
      exceedsBalance: false,
      feeSats: 50,
      isEstimating: false,
      status: 'ready',
      totalSats: 5050
    })
  })

  it('stays in estimating without warning while fee is being calculated even if amount exceeds spendable', () => {
    expect(
      resolveArkPaymentCost({
        amountSats: 5000,
        debouncedAmountSats: 5000,
        feeSats: undefined,
        isBalanceError: false,
        isFeeError: false,
        isFeeFetching: true,
        isFeePlaceholder: false,
        spendableSats: 1000
      })
    ).toStrictEqual({
      canConfirm: false,
      exceedsBalance: false,
      feeSats: undefined,
      isEstimating: true,
      status: 'estimating',
      totalSats: undefined
    })
  })

  it('stays in estimating while amount debounce or placeholder fee is in flight', () => {
    expect(
      resolveArkPaymentCost({
        amountSats: 10_000,
        debouncedAmountSats: 5000,
        feeSats: 50,
        isBalanceError: false,
        isFeeError: false,
        isFeeFetching: false,
        isFeePlaceholder: false,
        spendableSats: 8000
      })
    ).toStrictEqual({
      canConfirm: false,
      exceedsBalance: false,
      feeSats: undefined,
      isEstimating: true,
      status: 'estimating',
      totalSats: undefined
    })

    expect(
      resolveArkPaymentCost({
        amountSats: 10_000,
        debouncedAmountSats: 10_000,
        feeSats: 50,
        isBalanceError: false,
        isFeeError: false,
        isFeeFetching: true,
        isFeePlaceholder: true,
        spendableSats: 8000
      })
    ).toStrictEqual({
      canConfirm: false,
      exceedsBalance: false,
      feeSats: undefined,
      isEstimating: true,
      status: 'estimating',
      totalSats: undefined
    })
  })

  it('transitions to estimating while retrying a previously failed fee estimate', () => {
    expect(
      resolveArkPaymentCost({
        amountSats: 5000,
        debouncedAmountSats: 5000,
        feeSats: undefined,
        isBalanceError: false,
        isFeeError: true,
        isFeeFetching: true,
        isFeePlaceholder: false,
        spendableSats: 1000
      })
    ).toStrictEqual({
      canConfirm: false,
      exceedsBalance: false,
      feeSats: undefined,
      isEstimating: true,
      status: 'estimating',
      totalSats: undefined
    })
  })

  it('allows payment once balance and fee settle within spendable balance', () => {
    expect(
      resolveArkPaymentCost({
        amountSats: 5000,
        debouncedAmountSats: 5000,
        feeSats: 120,
        isBalanceError: false,
        isFeeError: false,
        isFeeFetching: false,
        isFeePlaceholder: false,
        spendableSats: 5120
      })
    ).toStrictEqual({
      canConfirm: true,
      exceedsBalance: false,
      feeSats: 120,
      isEstimating: false,
      status: 'ready',
      totalSats: 5120
    })
  })

  it('reports insufficient balance once fee is known and total exceeds spendable', () => {
    expect(
      resolveArkPaymentCost({
        amountSats: 5000,
        debouncedAmountSats: 5000,
        feeSats: 120,
        isBalanceError: false,
        isFeeError: false,
        isFeeFetching: false,
        isFeePlaceholder: false,
        spendableSats: 5119
      })
    ).toStrictEqual({
      canConfirm: false,
      exceedsBalance: true,
      feeSats: 120,
      isEstimating: false,
      status: 'insufficientBalance',
      totalSats: 5120
    })
  })

  it('reports feeUnavailable when fee estimation fails without a fee', () => {
    expect(
      resolveArkPaymentCost({
        amountSats: 5000,
        debouncedAmountSats: 5000,
        feeSats: undefined,
        isBalanceError: false,
        isFeeError: true,
        isFeeFetching: false,
        isFeePlaceholder: false,
        spendableSats: 10_000
      })
    ).toStrictEqual({
      canConfirm: false,
      exceedsBalance: false,
      feeSats: undefined,
      isEstimating: false,
      status: 'feeUnavailable',
      totalSats: undefined
    })

    expect(
      resolveArkPaymentCost({
        amountSats: 5000,
        debouncedAmountSats: 5000,
        feeSats: undefined,
        isBalanceError: false,
        isFeeError: true,
        isFeeFetching: false,
        isFeePlaceholder: false,
        spendableSats: 1000
      })
    ).toStrictEqual({
      canConfirm: false,
      exceedsBalance: true,
      feeSats: undefined,
      isEstimating: false,
      status: 'feeUnavailable',
      totalSats: undefined
    })
  })
})
