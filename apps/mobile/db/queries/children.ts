import type { Transaction } from '@/types/models/Transaction'
import { groupBy } from '@/utils/array'
import { attachBrantaPayees } from '@/utils/brantaPayee'

import { getDb } from '../connection'
import { rowToTransaction } from '../mappers'
import type { TransactionRow, TxInputRow, TxOutputRow } from '../mappers'
import { getBrantaPayeesByAccount } from './brantaPayees'

/**
 * Bulk fetching of parent/child rows.
 *
 * Child tables are read with one query per table per account and grouped in
 * JS, instead of one query per parent row. Ordering clauses keep the per-parent
 * order the mappers rely on when building `vin` / `vout`.
 */

type TxChildRow = { tx_id: string }

function groupChildRowsByTxId<T extends TxChildRow>(
  rows: T[]
): Map<string, T[]> {
  return groupBy(rows, (row) => row.tx_id)
}

function getTxInputsByAccount(accountId: string) {
  const db = getDb()
  const { rows } = db.execute<TxInputRow & TxChildRow>(
    'SELECT * FROM tx_inputs WHERE account_id = ? ORDER BY tx_id, input_index',
    [accountId]
  )
  return groupChildRowsByTxId(rows._array)
}

function getTxOutputsByAccount(accountId: string) {
  const db = getDb()
  const { rows } = db.execute<TxOutputRow & TxChildRow>(
    'SELECT * FROM tx_outputs WHERE account_id = ? ORDER BY tx_id, output_index',
    [accountId]
  )
  return groupChildRowsByTxId(rows._array)
}

/**
 * Hydrate every transaction of an account using 3 queries total, regardless of
 * how many transactions the account has.
 */
function hydrateTransactionRows(
  txRows: TransactionRow[],
  accountId: string
): Transaction[] {
  const inputsByTxId = getTxInputsByAccount(accountId)
  const outputsByTxId = getTxOutputsByAccount(accountId)
  const payees = getBrantaPayeesByAccount(accountId)

  return attachBrantaPayees(
    txRows.map((txRow) =>
      rowToTransaction(
        txRow,
        inputsByTxId.get(txRow.id) ?? [],
        outputsByTxId.get(txRow.id) ?? []
      )
    ),
    payees
  )
}

type AddressJunctionRow = { address: string; ref: string }

function getAddressJunctions(
  accountId: string,
  table: 'address_transactions' | 'address_utxos',
  refColumn: 'tx_id' | 'utxo_ref'
): Map<string, string[]> {
  const db = getDb()
  const { rows: junctionRows } = db.execute<AddressJunctionRow>(
    `SELECT address, ${refColumn} AS ref FROM ${table} WHERE account_id = ?`,
    [accountId]
  )
  const grouped = groupBy(junctionRows._array, (row) => row.address)
  const refsByAddress = new Map<string, string[]>()
  for (const [address, rows] of grouped) {
    refsByAddress.set(
      address,
      rows.map((row) => row.ref)
    )
  }
  return refsByAddress
}

function getAddressTxIdsByAccount(accountId: string) {
  return getAddressJunctions(accountId, 'address_transactions', 'tx_id')
}

function getAddressUtxoRefsByAccount(accountId: string) {
  return getAddressJunctions(accountId, 'address_utxos', 'utxo_ref')
}

export {
  getAddressTxIdsByAccount,
  getAddressUtxoRefsByAccount,
  hydrateTransactionRows
}
