import { useBlockchainStore } from '@/store/blockchain'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Account } from '@/types/models/Account'
import type { Utxo } from '@/types/models/Utxo'
import { autoSelectUtxos } from '@/utils/contentProcessor'
import { getUsableFeeRate } from '@/utils/feeWarnings'
import { canSpendUtxo } from '@/utils/utxoList'

type PrefillSendFromAccountParams = {
  account: Account
  address: string
  amountSats: number
  label: string
  // Must be an estimate for the account's own network.
  feeRateSatPerVb: number | null
}

/**
 * Opens an empty draft on the account. Switching to it first saves the draft
 * of the account being left; clearing then drops the account's own old draft.
 */
export function startFreshTransaction(account: Account): void {
  // Send screens broadcast through the selected network's server, and an Ark
  // account, unlike the account list, does not switch the selected network.
  useBlockchainStore.getState().setSelectedNetwork(account.network)
  const store = useTransactionBuilderStore.getState()
  store.setAccountId(account.id)
  store.clearTransaction()
  store.setAccountId(account.id)
}

const DEFAULT_UTXO_SPEND_FEE_RATE = 1

export function startUtxoSpend(account: Account, utxo: Utxo): boolean {
  if (!canSpendUtxo(account, utxo)) {
    return false
  }
  startFreshTransaction(account)
  const store = useTransactionBuilderStore.getState()
  store.addInput(utxo)
  // A send screen still mounted from an earlier draft hydrates the
  // recommended fee rate only once, so the fresh draft carries a usable rate.
  const feeRate =
    getUsableFeeRate(useBlockchainStore.getState().nextBlockFee) ??
    DEFAULT_UTXO_SPEND_FEE_RATE
  store.setFeeRate(feeRate)
  return true
}

/**
 * Starts a fresh transaction in the builder that pays one output from the
 * account, with coins already picked at the given fee rate.
 */
export function prefillSendFromAccount({
  account,
  address,
  amountSats,
  label,
  feeRateSatPerVb
}: PrefillSendFromAccountParams): void {
  startFreshTransaction(account)
  const store = useTransactionBuilderStore.getState()
  store.addOutput({ amount: amountSats, label, to: address })
  autoSelectUtxos(account, { address, amountSats }, feeRateSatPerVb, {
    addInput: store.addInput,
    setFeeRate: store.setFeeRate
  })
}
