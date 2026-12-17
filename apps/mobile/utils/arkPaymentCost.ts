export type ArkPaymentCostInput = {
  amountSats: number
  debouncedAmountSats: number
  spendableSats: number | undefined
  isBalanceError: boolean
  feeSats: number | undefined
  isFeeFetching: boolean
  isFeePlaceholder: boolean
  isFeeError: boolean
}

export type ArkPaymentCostState =
  | {
      status: 'idle'
      canConfirm: false
      isEstimating: false
      exceedsBalance: false
      feeSats: undefined
      totalSats: undefined
    }
  | {
      status: 'estimating'
      canConfirm: false
      isEstimating: true
      exceedsBalance: false
      feeSats: undefined
      totalSats: undefined
    }
  | {
      status: 'balanceUnavailable'
      canConfirm: false
      isEstimating: false
      exceedsBalance: false
      feeSats: undefined
      totalSats: undefined
    }
  | {
      status: 'feeUnavailable'
      canConfirm: false
      isEstimating: false
      exceedsBalance: boolean
      feeSats: undefined
      totalSats: undefined
    }
  | {
      status: 'insufficientBalance'
      canConfirm: false
      isEstimating: false
      exceedsBalance: true
      feeSats: number
      totalSats: number
    }
  | {
      status: 'ready'
      canConfirm: true
      isEstimating: false
      exceedsBalance: false
      feeSats: number
      totalSats: number
    }

/**
 * Resolves the payment cost state for an Ark send or Lightning payment.
 *
 * Balance checks wait until both spendable balance and the fee estimate for the
 * current amount are settled so the UI never flashes an insufficient-balance
 * warning while calculating fees.
 */
export function resolveArkPaymentCost({
  amountSats,
  debouncedAmountSats,
  spendableSats,
  isBalanceError,
  feeSats,
  isFeeFetching,
  isFeePlaceholder,
  isFeeError
}: ArkPaymentCostInput): ArkPaymentCostState {
  if (amountSats <= 0) {
    return {
      canConfirm: false,
      exceedsBalance: false,
      feeSats: undefined,
      isEstimating: false,
      status: 'idle',
      totalSats: undefined
    }
  }

  if (spendableSats === undefined && isBalanceError) {
    return {
      canConfirm: false,
      exceedsBalance: false,
      feeSats: undefined,
      isEstimating: false,
      status: 'balanceUnavailable',
      totalSats: undefined
    }
  }

  const amountPendingDebounce = debouncedAmountSats !== amountSats
  const balancePending = spendableSats === undefined
  const feePending =
    amountPendingDebounce ||
    isFeePlaceholder ||
    (feeSats === undefined && !isFeeError) ||
    (feeSats === undefined && isFeeFetching)

  if (balancePending || feePending) {
    return {
      canConfirm: false,
      exceedsBalance: false,
      feeSats: undefined,
      isEstimating: true,
      status: 'estimating',
      totalSats: undefined
    }
  }

  if (feeSats === undefined) {
    return {
      canConfirm: false,
      exceedsBalance: amountSats > spendableSats,
      feeSats: undefined,
      isEstimating: false,
      status: 'feeUnavailable',
      totalSats: undefined
    }
  }

  const totalSats = amountSats + feeSats
  if (totalSats > spendableSats) {
    return {
      canConfirm: false,
      exceedsBalance: true,
      feeSats,
      isEstimating: false,
      status: 'insufficientBalance',
      totalSats
    }
  }

  return {
    canConfirm: true,
    exceedsBalance: false,
    feeSats,
    isEstimating: false,
    status: 'ready',
    totalSats
  }
}
