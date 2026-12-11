import { router } from 'expo-router'

import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Account } from '@/types/models/Account'
import type { Utxo } from '@/types/models/Utxo'
import { pickFreshReceiveAddress } from '@/utils/addressExposure'

type StartExposureSweepParams = {
  account: Account
  utxos: Utxo[]
  destinationAddress?: string
  label: string
}

/**
 * Prefills the transaction builder with the exposed UTXOs as inputs and a
 * fresh unused receive address (when available) as the destination, then
 * navigates to the IO preview screen so the user can review fees and sign.
 */
export function startExposureSweep({
  account,
  utxos,
  destinationAddress,
  label
}: StartExposureSweepParams): boolean {
  if (utxos.length === 0) {
    return false
  }

  const excludedSourceAddresses = new Set<string>()
  for (const utxo of utxos) {
    if (utxo.addressTo) {
      excludedSourceAddresses.add(utxo.addressTo)
    }
  }
  const freshAddress =
    destinationAddress ??
    pickFreshReceiveAddress(account.addresses, excludedSourceAddresses)?.address

  const totalSats = utxos.reduce((sum, utxo) => sum + utxo.value, 0)
  const builder = useTransactionBuilderStore.getState()

  builder.replaceDraft(account.id, {
    fee: 0,
    feeRate: 0,
    inputs: utxos,
    outputs: freshAddress
      ? [
          {
            amount: totalSats,
            label,
            to: freshAddress
          }
        ]
      : []
  })

  router.navigate(`/signer/bitcoin/account/${account.id}/signAndSend/ioPreview`)
  return true
}
