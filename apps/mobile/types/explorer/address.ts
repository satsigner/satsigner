import type { ExplorerDataSource } from '@/types/explorer/capabilities'

export type ExplorerAddressUtxo = {
  txid: string
  vout: number
  value: number
  height?: number
}

export type ExplorerAddressData = {
  address: string
  confirmed: number
  unconfirmed: number
  /** Empty when the server refuses to list the coins of a busy address. */
  utxos: ExplorerAddressUtxo[]
  /** Esplora only lists the most recent page. */
  txids: string[]
  /** Confirmation height per txid, when the backend already exposed it. */
  heightByTxid?: Record<string, number>
  /** Total funded output count (confirmed + mempool), when reported by Esplora. */
  fundedTxoCount?: number
  /** Total spent output count (confirmed + mempool), when reported by Esplora. */
  spentTxoCount?: number
  /** Total transaction count (confirmed + mempool), when reported by Esplora. */
  txCount?: number
  source: ExplorerDataSource
}
