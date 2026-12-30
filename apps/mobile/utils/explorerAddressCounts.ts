import type { ExplorerAddressData } from '@/types/explorer/address'

type AddressCounts = {
  txCount: number
  utxoCount: number
}

function countUtxos({
  fundedTxoCount,
  spentTxoCount,
  utxos
}: Pick<ExplorerAddressData, 'fundedTxoCount' | 'spentTxoCount' | 'utxos'>) {
  if (
    utxos.length > 0 ||
    fundedTxoCount === undefined ||
    spentTxoCount === undefined
  ) {
    return utxos.length
  }
  return Math.max(0, fundedTxoCount - spentTxoCount)
}

/** Real totals of an address, even when its coins or history are not listed. */
function getExplorerAddressCounts(data: ExplorerAddressData): AddressCounts {
  return {
    txCount: data.txCount ?? data.txids.length,
    utxoCount: countUtxos(data)
  }
}

export { getExplorerAddressCounts }
