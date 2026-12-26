import { DUST_LIMIT } from '@/constants/btc'
import type { Output } from '@/types/models/Output'
import type { Network } from '@/types/settings/blockchain'
import type { Message } from '@/types/ui/notice'
import { matchAddressNetwork } from '@/utils/bitcoin'

/** An amount of 0 is an output whose amount is still to be set. */
function isImportableAmount(amount: number): boolean {
  return amount === 0 || (Number.isSafeInteger(amount) && amount >= DUST_LIMIT)
}

export function getImportedOutputsError(
  outputs: Pick<Output, 'amount' | 'to'>[],
  network: Network
): Message | undefined {
  const badAddress = outputs.find(
    ({ to }) => matchAddressNetwork(to, network) !== 'match'
  )
  if (badAddress) {
    return {
      key: 'transaction.preview.invalidAddressFormat',
      params: { address: badAddress.to }
    }
  }

  const badAmount = outputs.find(({ amount }) => !isImportableAmount(amount))
  if (badAmount) {
    return {
      key: 'transaction.error.importedAmountInvalid',
      params: { address: badAmount.to, min: DUST_LIMIT }
    }
  }

  return undefined
}
