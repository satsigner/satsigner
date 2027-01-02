import { DUST_LIMIT } from '@/constants/btc'
import type { AutoSelectUtxosAlgorithm } from '@/types/models/AutoSelectUtxos'
import type { Output } from '@/types/models/Output'
import type { Utxo } from '@/types/models/Utxo'
import { estimateTransactionSize } from '@/utils/transaction'
import type { MultisigSpendPolicy, TransactionSize } from '@/utils/transaction'
import { sumUtxoValues } from '@/utils/utxo'

function sumOutputAmounts(outputs: readonly Output[]): number {
  return outputs.reduce((sum, output) => sum + output.amount, 0)
}

export function getTransactionRemainingBalance(
  totalInputSats: number,
  totalOutputSats: number,
  minerFeeSats: number
): number {
  return totalInputSats - totalOutputSats - minerFeeSats
}

export function isTransactionUnderfunded(
  totalInputSats: number,
  totalOutputSats: number,
  minerFeeSats: number
): boolean {
  return (
    getTransactionRemainingBalance(
      totalInputSats,
      totalOutputSats,
      minerFeeSats
    ) < 0
  )
}

export function getOutputMaxAllowedSats(params: {
  totalInputSats: number
  minerFeeSats: number
  outputAmountSats: number
  outputsTotalSats: number
}): number {
  const otherOutputsTotal = params.outputsTotalSats - params.outputAmountSats
  return Math.max(
    0,
    params.totalInputSats - params.minerFeeSats - otherOutputsTotal
  )
}

export function getCommittedTransactionOutputSats(
  paymentOutputSats: number,
  stonewallPreviewOutputSats: number[]
): number {
  return (
    paymentOutputSats +
    stonewallPreviewOutputSats.reduce((sum, amount) => sum + amount, 0)
  )
}

export function getFundingMinerFeeSats(params: {
  projectedMinerFeeSats: number
  stonewallMinerFeeSats?: number | null
}): number {
  if (
    typeof params.stonewallMinerFeeSats === 'number' &&
    !Number.isNaN(params.stonewallMinerFeeSats) &&
    params.stonewallMinerFeeSats >= 0
  ) {
    return params.stonewallMinerFeeSats
  }

  return params.projectedMinerFeeSats
}

/**
 * The rate a fee pays for a size. It is above the chosen rate when a leftover
 * too small for change goes to the fee.
 */
export function getPaidFeeRate(params: {
  chosenFeeRate: number
  minerFeeSats: number
  vsize: number
}): number {
  const { chosenFeeRate, minerFeeSats, vsize } = params
  return vsize > 0 ? minerFeeSats / vsize : chosenFeeRate
}

/**
 * Size and fee of the transaction as it will be built. Change that would be
 * below the dust limit after paying for its own output is never created.
 */
export function estimateFundedTransaction(params: {
  feeRate: number
  inputs: Utxo[]
  multisig?: MultisigSpendPolicy
  outputs: Output[]
}): TransactionSize & { hasChange: boolean; minerFeeSats: number } {
  const { feeRate, inputs, multisig, outputs } = params
  const sizeWithoutChange = estimateTransactionSize(inputs, outputs, {
    multisig
  })
  if (inputs.length === 0) {
    return { ...sizeWithoutChange, hasChange: false, minerFeeSats: 0 }
  }

  const sizeWithChange = estimateTransactionSize(inputs, outputs, {
    hasChange: true,
    multisig
  })
  const changeSats = getTransactionRemainingBalance(
    sumUtxoValues(inputs),
    sumOutputAmounts(outputs),
    Math.round(feeRate * sizeWithChange.vsize)
  )
  const hasChange = changeSats >= DUST_LIMIT
  const size = hasChange ? sizeWithChange : sizeWithoutChange

  return {
    ...size,
    hasChange,
    minerFeeSats: Math.round(feeRate * size.vsize)
  }
}

/** The most the last output can take when nothing is left over for change. */
export function getMaxSpendableSats(params: {
  feeRate: number
  inputs: Utxo[]
  multisig?: MultisigSpendPolicy
  otherOutputs: Output[]
  recipientAddress: string
}): number {
  const { feeRate, inputs, multisig, otherOutputs, recipientAddress } = params
  const { vsize } = estimateTransactionSize(
    inputs,
    [
      ...otherOutputs,
      { amount: 0, label: '', localId: '', to: recipientAddress }
    ],
    { multisig }
  )
  return getTransactionRemainingBalance(
    sumUtxoValues(inputs),
    sumOutputAmounts(otherOutputs),
    Math.round(feeRate * vsize)
  )
}

export function shouldDeferUnderfundedWarning(params: {
  defaultAutoSelectAlgorithm: AutoSelectUtxosAlgorithm
  inputsCount: number
  isAutoSelectPending: boolean
  isSelectingUtxos: boolean
  outputsCount: number
  selectedAlgorithm: AutoSelectUtxosAlgorithm
}): boolean {
  if (params.isSelectingUtxos) {
    return true
  }

  if (params.isAutoSelectPending && params.inputsCount === 0) {
    return true
  }

  if (params.outputsCount === 0 || params.inputsCount > 0) {
    return false
  }

  if (params.selectedAlgorithm !== 'user') {
    return true
  }

  return params.defaultAutoSelectAlgorithm !== 'user'
}
