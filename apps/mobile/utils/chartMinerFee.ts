import { COINBASE_PREV_TXID } from '@/constants/btc'

type ChartFeeInput = {
  txid: string
  value: number
  valueIsKnown: boolean
}

function isCoinbase(inputs: ChartFeeInput[]) {
  return inputs.every((input) => input.txid === COINBASE_PREV_TXID)
}

/**
 * Miner fee to draw on a transaction chart, or undefined when there is none
 * to show: a coinbase pays no fee, and unknown or synthesized prevout values
 * can make the difference meaningless or negative.
 */
export function chartMinerFee(
  inputs: ChartFeeInput[],
  totalOutputValue: number
): number | undefined {
  if (inputs.length === 0 || isCoinbase(inputs)) {
    return undefined
  }
  if (!inputs.every((input) => input.valueIsKnown)) {
    return undefined
  }
  const totalInputValue = inputs.reduce((sum, input) => sum + input.value, 0)
  const fee = totalInputValue - totalOutputValue
  return fee >= 0 ? fee : undefined
}
