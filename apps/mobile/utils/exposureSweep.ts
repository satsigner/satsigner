import { router } from 'expo-router'

import { DUST_LIMIT } from '@/constants/btc'
import { useBlockchainStore } from '@/store/blockchain'
import { useSettingsStore } from '@/store/settings'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Account } from '@/types/models/Account'
import type { FeeReplacementDraft } from '@/types/models/FeeReplacement'
import type { Utxo } from '@/types/models/Utxo'
import { pickFreshReceiveAddress } from '@/utils/addressExposure'
import { getUsableFeeRate } from '@/utils/feeWarnings'
import { getUtxoOutpoint } from '@/utils/outpoint'
import {
  estimateTransactionSize,
  getMultisigSpendPolicy
} from '@/utils/transaction'
import { sumUtxoValues } from '@/utils/utxo'
import { applyUtxoDenylist } from '@/utils/utxoList'

type ExposureSweepParams = {
  account: Pick<
    Account,
    | 'addresses'
    | 'excludedUtxoOutpoints'
    | 'keyCount'
    | 'keys'
    | 'keysRequired'
    | 'policyType'
    | 'transactions'
    | 'utxos'
  >
  utxos: Utxo[]
  label: string
}

type StartExposureSweepParams = ExposureSweepParams & {
  account: Account
}

export function getSweepableUtxos(
  account: Pick<Account, 'excludedUtxoOutpoints'>,
  utxos: Utxo[]
): Utxo[] {
  return applyUtxoDenylist(utxos, account.excludedUtxoOutpoints ?? [])
}

export type ExposureSweepConfirmation = {
  discardsDraft: boolean
  labels: string[]
}

export function needsExposureSweepConfirmation({
  discardsDraft,
  labels
}: ExposureSweepConfirmation): boolean {
  return discardsDraft || labels.length > 1
}

function getHeldUtxos(account: Pick<Account, 'utxos'>, utxos: Utxo[]): Utxo[] {
  const requested = new Set(utxos.map(getUtxoOutpoint))
  return account.utxos.filter((utxo) => requested.has(getUtxoOutpoint(utxo)))
}

// Stored address summaries can lag behind a payment, so any address the
// account has seen in its transactions or UTXOs counts as used.
function getUsedAddresses(
  account: Pick<Account, 'transactions' | 'utxos'>,
  utxos: Utxo[]
): Set<string> {
  return new Set([
    ...[...account.utxos, ...utxos].flatMap((utxo) =>
      utxo.addressTo ? [utxo.addressTo] : []
    ),
    ...account.transactions.flatMap((tx) =>
      tx.vout.map((output) => output.address)
    )
  ])
}

/**
 * Spends the sweepable UTXOs to a fresh unused receive address, minus the
 * miner fee at `feeRate`. Without a fee estimate, a fresh address, or enough
 * value above dust, the draft carries the inputs alone so the user picks the
 * destination. Without an estimate ioPreview fills in the fee rate later,
 * which would underfund an amount fixed now.
 */
export function buildExposureSweepDraft({
  account,
  feeRate,
  label,
  taprootExposed,
  utxos
}: ExposureSweepParams & {
  feeRate: number | null
  taprootExposed: boolean
}): FeeReplacementDraft | undefined {
  const inputs = getSweepableUtxos(account, getHeldUtxos(account, utxos))
  if (inputs.length === 0) {
    return undefined
  }

  const inputsOnly = { fee: 0, feeRate: feeRate ?? 0, inputs, outputs: [] }
  if (feeRate === null) {
    return inputsOnly
  }

  const destination = pickFreshReceiveAddress(
    account.addresses,
    getUsedAddresses(account, utxos),
    { taprootExposed }
  )
  if (!destination) {
    return inputsOnly
  }

  const output = { amount: 0, label, to: destination.address }
  const { vsize } = estimateTransactionSize(
    inputs,
    [{ ...output, localId: '0' }],
    { multisig: getMultisigSpendPolicy(account) }
  )
  const fee = Math.round(feeRate * vsize)
  const amount = sumUtxoValues(inputs) - fee
  if (amount < DUST_LIMIT) {
    return inputsOnly
  }

  return { fee, feeRate, inputs, outputs: [{ ...output, amount }] }
}

export function startExposureSweep({
  account,
  label,
  utxos
}: StartExposureSweepParams): boolean {
  const draft = buildExposureSweepDraft({
    account,
    feeRate: getUsableFeeRate(useBlockchainStore.getState().nextBlockFee),
    label,
    taprootExposed: useSettingsStore.getState().flagTaprootExposure,
    utxos
  })
  if (!draft) {
    return false
  }

  useTransactionBuilderStore.getState().replaceDraft(account.id, draft)
  router.navigate(`/signer/bitcoin/account/${account.id}/signAndSend/ioPreview`)
  return true
}
