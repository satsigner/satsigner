import { useShallow } from 'zustand/react/shallow'

import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Account } from '@/types/models/Account'
import { getUtxoOutpoint } from '@/utils/outpoint'
import { adviseAccountCoinSelection } from '@/utils/privacy/adapters/coinSelectionAdapter'
import type { CoinSelectionAdvice } from '@/utils/privacy/coin-selection'

type UseCoinSelectionAdviceParams = {
  account: Account | undefined
}

export type ApplyPlanInput = readonly {
  utxo: { txid: string; vout: number }
}[]

export type CoinSelectionAdviceState = {
  advice: CoinSelectionAdvice
  paymentAmount: number
  applyPlan: (selected: ApplyPlanInput) => void
}

/**
 * Privacy-ranked coin selection for the payment currently being built: the
 * amount is the sum of the draft outputs, the rate is the draft's fee rate.
 * Returns null while there is no payment amount to advise on.
 */
export function useCoinSelectionAdvice({
  account
}: UseCoinSelectionAdviceParams): CoinSelectionAdviceState | null {
  const [outputs, feeRate, addInput, removeInput] = useTransactionBuilderStore(
    useShallow((state) => [
      state.outputs,
      state.feeRate,
      state.addInput,
      state.removeInput
    ])
  )

  if (!account || outputs.length === 0) {
    return null
  }

  const paymentAmount = outputs.reduce((sum, output) => sum + output.amount, 0)
  if (paymentAmount <= 0 || feeRate <= 0) {
    return null
  }

  const [firstOutput] = outputs
  const advice = adviseAccountCoinSelection({
    account,
    amount: paymentAmount,
    feeRate,
    recipientAddress: firstOutput?.to
  })

  const accountUtxos = account.utxos

  function applyPlan(selected: ApplyPlanInput) {
    const chosen = new Set(
      selected.map((coin) => `${coin.utxo.txid}:${coin.utxo.vout}`)
    )
    for (const utxo of accountUtxos) {
      if (chosen.has(getUtxoOutpoint(utxo))) {
        addInput(utxo)
      } else {
        removeInput(utxo)
      }
    }
  }

  return { advice, applyPlan, paymentAmount }
}
