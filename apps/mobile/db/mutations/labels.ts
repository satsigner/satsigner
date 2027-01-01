import type {
  NitroSQLiteConnection,
  SQLiteValue
} from 'react-native-nitro-sqlite'

import type { Label } from '@/types/bips/329'
import {
  formatChangeLabel,
  isBareChangeLabel,
  upgradeBareChangeLabel
} from '@/utils/autoLabel'

import { bulkInsert } from '../bulkInsert'
import { runTransaction } from '../connection'
import { dateToIso, optionalToJson } from '../mappers'

type TransactionContext = NitroSQLiteConnection

const LABELS_INSERT = `INSERT OR REPLACE INTO labels (
  ref, account_id, type, label, fee, fmv, height, heights,
  keypath, origin, rate, spendable, time, value
)`
const LABELS_COLUMNS = 14

// The utxo also tells, since a change address may not be stored yet.
const IS_INTERNAL_TX_OUTPUT = `(
  EXISTS (
    SELECT 1 FROM addresses a
    WHERE a.address = tx_outputs.address AND a.account_id = tx_outputs.account_id
      AND a.keychain = 'internal'
  )
  OR EXISTS (
    SELECT 1 FROM utxos u
    WHERE u.txid = tx_outputs.tx_id AND u.vout = tx_outputs.output_index
      AND u.account_id = tx_outputs.account_id AND u.keychain = 'internal'
  )
)`

function upsertLabels(
  tx: TransactionContext,
  accountId: string,
  labels: Record<string, Label>
) {
  const rows: SQLiteValue[][] = []

  for (const [ref, label] of Object.entries(labels)) {
    if (!label || !label.label) {
      continue
    }
    rows.push([
      ref,
      accountId,
      label.type,
      label.label,
      label.fee ?? null,
      optionalToJson(label.fmv),
      label.height ?? null,
      optionalToJson(label.heights),
      label.keypath ?? null,
      label.origin ?? null,
      optionalToJson(label.rate),
      label.spendable !== undefined ? (label.spendable ? 1 : 0) : null,
      dateToIso(label.time),
      label.value ?? null
    ])
  }

  bulkInsert(tx, LABELS_INSERT, LABELS_COLUMNS, rows)
}

function importLabels(accountId: string, labels: Label[]): number {
  let labelsAdded = 0

  runTransaction((tx) => {
    for (const labelObj of labels) {
      tx.execute(
        `INSERT OR REPLACE INTO labels (ref, account_id, type, label, fee, fmv, height, heights, keypath, origin, rate, spendable, time, value)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          labelObj.ref,
          accountId,
          labelObj.type,
          labelObj.label,
          labelObj.fee ?? null,
          optionalToJson(labelObj.fmv),
          labelObj.height ?? null,
          optionalToJson(labelObj.heights),
          labelObj.keypath ?? null,
          labelObj.origin ?? null,
          optionalToJson(labelObj.rate),
          labelObj.spendable !== undefined
            ? labelObj.spendable
              ? 1
              : 0
            : null,
          dateToIso(labelObj.time),
          labelObj.value ?? null
        ]
      )

      if (labelObj.type === 'tx') {
        const { rowsAffected } = tx.execute(
          'UPDATE transactions SET label = ? WHERE id = ? AND account_id = ?',
          [labelObj.label, labelObj.ref, accountId]
        )
        if (rowsAffected > 0) {
          labelsAdded += 1
        }
      } else if (labelObj.type === 'output') {
        // ref format: txid:vout
        const parts = labelObj.ref.split(':')
        if (parts.length >= 2) {
          const txid = parts.slice(0, -1).join(':')
          const vout = Number(parts.at(-1))
          const { rowsAffected } = tx.execute(
            'UPDATE utxos SET label = ? WHERE txid = ? AND vout = ? AND account_id = ?',
            [labelObj.label, txid, vout, accountId]
          )
          if (rowsAffected > 0) {
            labelsAdded += 1
          }
        }
      } else if (labelObj.type === 'addr') {
        const { rowsAffected } = tx.execute(
          'UPDATE addresses SET label = ? WHERE address = ? AND account_id = ?',
          [labelObj.label, labelObj.ref, accountId]
        )
        if (rowsAffected > 0) {
          labelsAdded += 1
        }
      }
    }
  })

  return labelsAdded
}

function cascadeAddrLabel(accountId: string, addr: string, label: string) {
  runTransaction((tx) => {
    // 1. Set/update the address label
    tx.execute(
      `INSERT INTO labels (ref, account_id, type, label) VALUES (?, ?, 'addr', ?)
       ON CONFLICT(ref, account_id) DO UPDATE SET label = excluded.label`,
      [addr, accountId, label]
    )
    tx.execute(
      'UPDATE addresses SET label = ? WHERE address = ? AND account_id = ?',
      [label, addr, accountId]
    )

    // 2. Cascade to unlabeled UTXOs at this address
    tx.execute(
      `INSERT OR IGNORE INTO labels (ref, account_id, type, label)
       SELECT (u.txid || ':' || u.vout), ?, 'output', ?
       FROM utxos u
       WHERE u.address_to = ? AND u.account_id = ? AND ? != ''
         AND NOT EXISTS (
           SELECT 1 FROM labels l
           WHERE l.ref = (u.txid || ':' || u.vout) AND l.account_id = ?
         )`,
      [accountId, label, addr, accountId, label, accountId]
    )
    tx.execute(
      `UPDATE utxos SET label = ?
       WHERE address_to = ? AND account_id = ?
         AND NOT EXISTS (
           SELECT 1 FROM labels l
           WHERE l.ref = (utxos.txid || ':' || utxos.vout)
             AND l.account_id = ? AND l.type = 'output'
             AND l.label != ?
         )`,
      [label, addr, accountId, accountId, label]
    )

    // 3. Cascade to unlabeled TXs that have outputs to this address
    tx.execute(
      `INSERT OR IGNORE INTO labels (ref, account_id, type, label)
       SELECT o.tx_id, ?, 'tx', ?
       FROM tx_outputs o
       WHERE o.address = ? AND o.account_id = ? AND ? != ''
         AND NOT EXISTS (
           SELECT 1 FROM labels l WHERE l.ref = o.tx_id AND l.account_id = ?
         )`,
      [accountId, label, addr, accountId, label, accountId]
    )
    tx.execute(
      `UPDATE transactions SET label = ?
       WHERE account_id = ?
         AND id IN (SELECT o.tx_id FROM tx_outputs o WHERE o.address = ? AND o.account_id = ?)
         AND NOT EXISTS (
           SELECT 1 FROM labels l
           WHERE l.ref = transactions.id AND l.account_id = ? AND l.type = 'tx'
             AND l.label != ?
         )`,
      [label, accountId, addr, accountId, accountId, label]
    )

    // 4. Cascade to unlabeled TXs that spend from this address
    //    (inputs whose previous output resolves to this address)
    tx.execute(
      `INSERT OR IGNORE INTO labels (ref, account_id, type, label)
       SELECT i.tx_id, ?, 'tx', ?
       FROM tx_inputs i
       JOIN tx_outputs o ON o.tx_id = i.prev_txid AND o.output_index = i.prev_vout AND o.account_id = ?
       WHERE i.account_id = ? AND o.address = ? AND ? != ''
         AND NOT EXISTS (
           SELECT 1 FROM labels l WHERE l.ref = i.tx_id AND l.account_id = ?
         )`,
      [accountId, label, accountId, accountId, addr, label, accountId]
    )
    tx.execute(
      `UPDATE transactions SET label = ?
       WHERE account_id = ?
         AND id IN (
           SELECT i.tx_id FROM tx_inputs i
           JOIN tx_outputs o ON o.tx_id = i.prev_txid AND o.output_index = i.prev_vout AND o.account_id = ?
           WHERE i.account_id = ? AND o.address = ?
         )
         AND NOT EXISTS (
           SELECT 1 FROM labels l
           WHERE l.ref = transactions.id AND l.account_id = ? AND l.type = 'tx'
             AND l.label != ?
         )`,
      [label, accountId, accountId, accountId, addr, accountId, label]
    )
  })
}

function cascadeTxLabel(accountId: string, txid: string, label: string) {
  const hasLabel = Boolean(label.trim())
  const changeLabel = hasLabel ? formatChangeLabel(label) : label

  runTransaction((tx) => {
    // 1. Set/update the tx label
    tx.execute(
      `INSERT INTO labels (ref, account_id, type, label) VALUES (?, ?, 'tx', ?)
       ON CONFLICT(ref, account_id) DO UPDATE SET label = excluded.label`,
      [txid, accountId, label]
    )
    tx.execute(
      'UPDATE transactions SET label = ? WHERE id = ? AND account_id = ?',
      [label, txid, accountId]
    )

    // 2. Cascade to unlabeled outputs (vout), formatting internal outputs as change
    tx.execute(
      `INSERT OR IGNORE INTO labels (ref, account_id, type, label)
       SELECT (o.tx_id || ':' || o.output_index), ?, 'output',
         CASE
           WHEN a.keychain = 'internal' OR u.keychain = 'internal' THEN ?
           ELSE ?
         END
       FROM tx_outputs o
       LEFT JOIN addresses a ON a.address = o.address AND a.account_id = o.account_id
       LEFT JOIN utxos u ON u.txid = o.tx_id AND u.vout = o.output_index AND u.account_id = o.account_id
       WHERE o.tx_id = ? AND o.account_id = ?
         AND NOT EXISTS (
           SELECT 1 FROM labels l
           WHERE l.ref = (o.tx_id || ':' || o.output_index) AND l.account_id = ?
         )`,
      [accountId, changeLabel, label, txid, accountId, accountId]
    )

    if (hasLabel) {
      // Upgrade bare "[change]" / "[decoy]" output labels on internal outputs,
      // including tagged or repeated legacy forms, preserving each row's role and tags.
      const internalOutputRows = tx.execute<{
        label: string
        output_index: number
        ref: string
      }>(
        `SELECT l.ref, l.label, o.output_index
         FROM labels l
         JOIN tx_outputs o
           ON l.ref = (o.tx_id || ':' || o.output_index)
          AND l.account_id = o.account_id
         LEFT JOIN addresses a ON a.address = o.address AND a.account_id = o.account_id
         LEFT JOIN utxos u ON u.txid = o.tx_id AND u.vout = o.output_index AND u.account_id = o.account_id
         WHERE l.account_id = ? AND l.type = 'output'
           AND o.tx_id = ?
           AND (a.keychain = 'internal' OR u.keychain = 'internal')`,
        [accountId, txid]
      )
      for (const row of internalOutputRows.rows._array) {
        if (!isBareChangeLabel(row.label)) {
          continue
        }
        const upgraded = upgradeBareChangeLabel(row.label, label)
        tx.execute(
          `UPDATE labels SET label = ?
           WHERE account_id = ? AND ref = ? AND type = 'output'`,
          [upgraded, accountId, row.ref]
        )
        tx.execute(
          `UPDATE utxos SET label = ?
           WHERE account_id = ? AND txid = ? AND vout = ?`,
          [upgraded, accountId, txid, row.output_index]
        )
        tx.execute(
          `UPDATE tx_outputs SET label = ?
           WHERE account_id = ? AND tx_id = ? AND output_index = ?`,
          [upgraded, accountId, txid, row.output_index]
        )
      }
    }

    tx.execute(
      `UPDATE utxos SET label = CASE WHEN keychain = 'internal' THEN ? ELSE ? END
       WHERE account_id = ? AND txid = ?
         AND NOT EXISTS (
           SELECT 1 FROM labels l
           WHERE l.ref = (utxos.txid || ':' || utxos.vout)
             AND l.account_id = ? AND l.type = 'output'
             AND l.label != CASE WHEN utxos.keychain = 'internal' THEN ? ELSE ? END
         )`,
      [changeLabel, label, accountId, txid, accountId, changeLabel, label]
    )
    tx.execute(
      `UPDATE tx_outputs SET label = CASE WHEN ${IS_INTERNAL_TX_OUTPUT} THEN ? ELSE ? END
       WHERE tx_id = ? AND account_id = ?
         AND NOT EXISTS (
           SELECT 1 FROM labels l
           WHERE l.ref = (tx_outputs.tx_id || ':' || tx_outputs.output_index)
             AND l.account_id = ?
             AND l.label != CASE WHEN ${IS_INTERNAL_TX_OUTPUT} THEN ? ELSE ? END
         )`,
      [changeLabel, label, txid, accountId, accountId, changeLabel, label]
    )

    // 3. Cascade to unlabeled addresses from outputs, formatting internal addresses as change
    tx.execute(
      `INSERT OR IGNORE INTO labels (ref, account_id, type, label)
       SELECT o.address, ?, 'addr',
         CASE
           WHEN a.keychain = 'internal' OR u.keychain = 'internal' THEN ?
           ELSE ?
         END
       FROM tx_outputs o
       LEFT JOIN addresses a ON a.address = o.address AND a.account_id = o.account_id
       LEFT JOIN utxos u ON u.txid = o.tx_id AND u.vout = o.output_index AND u.account_id = o.account_id
       WHERE o.tx_id = ? AND o.account_id = ?
         AND o.address IS NOT NULL AND o.address != ''
         AND NOT EXISTS (
           SELECT 1 FROM labels l WHERE l.ref = o.address AND l.account_id = ?
         )`,
      [accountId, changeLabel, label, txid, accountId, accountId]
    )

    if (hasLabel) {
      const internalAddrRows = tx.execute<{ label: string; ref: string }>(
        `SELECT DISTINCT l.ref, l.label
         FROM labels l
         JOIN tx_outputs o ON l.ref = o.address AND l.account_id = o.account_id
         LEFT JOIN addresses a ON a.address = o.address AND a.account_id = o.account_id
         LEFT JOIN utxos u ON u.txid = o.tx_id AND u.vout = o.output_index AND u.account_id = o.account_id
         WHERE l.account_id = ? AND l.type = 'addr'
           AND o.tx_id = ?
           AND (a.keychain = 'internal' OR u.keychain = 'internal')`,
        [accountId, txid]
      )
      for (const row of internalAddrRows.rows._array) {
        if (!isBareChangeLabel(row.label)) {
          continue
        }
        const upgraded = upgradeBareChangeLabel(row.label, label)
        tx.execute(
          `UPDATE labels SET label = ?
           WHERE account_id = ? AND ref = ? AND type = 'addr'`,
          [upgraded, accountId, row.ref]
        )
        tx.execute(
          `UPDATE addresses SET label = ?
           WHERE account_id = ? AND address = ?`,
          [upgraded, accountId, row.ref]
        )
      }
    }

    tx.execute(
      `UPDATE addresses SET label = CASE WHEN keychain = 'internal' THEN ? ELSE ? END
       WHERE account_id = ?
         AND address IN (
           SELECT o.address FROM tx_outputs o
           WHERE o.tx_id = ? AND o.account_id = ?
         )
         AND NOT EXISTS (
           SELECT 1 FROM labels l
           WHERE l.ref = addresses.address AND l.account_id = ?
             AND l.label != CASE WHEN addresses.keychain = 'internal' THEN ? ELSE ? END
         )`,
      [
        changeLabel,
        label,
        accountId,
        txid,
        accountId,
        accountId,
        changeLabel,
        label
      ]
    )
  })
}

function cascadeUtxoLabel(
  accountId: string,
  txid: string,
  vout: number,
  label: string
) {
  const utxoRef = `${txid}:${vout}`

  runTransaction((tx) => {
    // 1. Set/update the UTXO label
    tx.execute(
      `INSERT INTO labels (ref, account_id, type, label) VALUES (?, ?, 'output', ?)
       ON CONFLICT(ref, account_id) DO UPDATE SET label = excluded.label`,
      [utxoRef, accountId, label]
    )
    tx.execute(
      'UPDATE utxos SET label = ? WHERE txid = ? AND vout = ? AND account_id = ?',
      [label, txid, vout, accountId]
    )

    // 2. Cascade to unlabeled TX
    tx.execute(
      `INSERT OR IGNORE INTO labels (ref, account_id, type, label)
       SELECT ?, ?, 'tx', ?
       WHERE NOT EXISTS (
         SELECT 1 FROM labels l WHERE l.ref = ? AND l.account_id = ?
       )`,
      [txid, accountId, label, txid, accountId]
    )
    tx.execute(
      `UPDATE transactions SET label = ?
       WHERE id = ? AND account_id = ?
         AND NOT EXISTS (
           SELECT 1 FROM labels l
           WHERE l.ref = ? AND l.account_id = ? AND l.type = 'tx'
             AND l.label != ?
         )`,
      [label, txid, accountId, txid, accountId, label]
    )
    tx.execute(
      `UPDATE tx_outputs SET label = ?
       WHERE tx_id = ? AND output_index = ? AND account_id = ?`,
      [label, txid, vout, accountId]
    )
    // Update vin label if this utxo is referenced as an input
    tx.execute(
      `UPDATE tx_inputs SET label = ?
       WHERE prev_txid = ? AND prev_vout = ? AND account_id = ?`,
      [label, txid, vout, accountId]
    )

    // 3. Cascade to unlabeled address of this UTXO
    tx.execute(
      `INSERT OR IGNORE INTO labels (ref, account_id, type, label)
       SELECT u.address_to, ?, 'addr', ?
       FROM utxos u
       WHERE u.txid = ? AND u.vout = ? AND u.account_id = ?
         AND u.address_to IS NOT NULL AND u.address_to != ''
         AND NOT EXISTS (
           SELECT 1 FROM labels l WHERE l.ref = u.address_to AND l.account_id = ?
         )`,
      [accountId, label, txid, vout, accountId, accountId]
    )
    tx.execute(
      `UPDATE addresses SET label = ?
       WHERE account_id = ?
         AND address = (
           SELECT u.address_to FROM utxos u
           WHERE u.txid = ? AND u.vout = ? AND u.account_id = ?
         )
         AND NOT EXISTS (
           SELECT 1 FROM labels l
           WHERE l.ref = addresses.address AND l.account_id = ?
             AND l.label != ?
         )`,
      [label, accountId, txid, vout, accountId, accountId, label]
    )
  })
}

export {
  cascadeAddrLabel,
  cascadeTxLabel,
  cascadeUtxoLabel,
  importLabels,
  upsertLabels
}
