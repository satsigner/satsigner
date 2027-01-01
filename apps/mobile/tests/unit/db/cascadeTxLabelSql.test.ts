import { DatabaseSync } from 'node:sqlite'
import type { SQLInputValue } from 'node:sqlite'

import { runTransaction } from '@/db/connection'
import { cascadeTxLabel } from '@/db/mutations/labels'
import { runMigrations } from '@/db/schema'

jest.mock<typeof import('@/db/connection')>('@/db/connection', () => ({
  getDb: jest.fn(),
  runTransaction: jest.fn()
}))

const CHANGE = 'bc1qchange'
const PAYEE = 'bc1qpayee'

function openDatabase() {
  const db = new DatabaseSync(':memory:', {
    enableForeignKeyConstraints: false
  })
  const execute = jest.fn((sql: string, params: SQLInputValue[] = []) => {
    const rows = db.prepare(sql).all(...params)
    return { results: rows, rows: { _array: rows }, rowsAffected: 0 }
  })
  jest.mocked(runTransaction).mockImplementation((cb) => {
    cb({ execute })
  })
  runMigrations({ execute })
  db.exec(`
    INSERT INTO transactions (id, account_id, type) VALUES ('tx-1', 'acc-1', 'send');
    INSERT INTO tx_outputs (tx_id, account_id, output_index, address, value, script)
    VALUES ('tx-1', 'acc-1', 0, '${PAYEE}', 1000, ''),
           ('tx-1', 'acc-1', 1, '${CHANGE}', 2000, '');
    INSERT INTO utxos (txid, vout, account_id, address_to, keychain, value)
    VALUES ('tx-1', 1, 'acc-1', '${CHANGE}', 'internal', 2000);
  `)
  return db
}

function readLabels(db: DatabaseSync) {
  return Object.fromEntries(
    db
      .prepare('SELECT ref, label FROM labels')
      .all()
      .map((row) => [row.ref, row.label])
  )
}

describe('cascadeTxLabel on a real database', () => {
  it('labels change as change when its address is not stored yet', () => {
    const db = openDatabase()

    cascadeTxLabel('acc-1', 'tx-1', 'Rent')

    expect(
      db
        .prepare('SELECT label FROM tx_outputs ORDER BY output_index')
        .all()
        .map((row) => row.label)
    ).toStrictEqual(['Rent', '[change] Rent'])
    expect(readLabels(db)).toStrictEqual({
      [CHANGE]: '[change] Rent',
      [PAYEE]: 'Rent',
      'tx-1': 'Rent',
      'tx-1:0': 'Rent',
      'tx-1:1': '[change] Rent'
    })
  })

  it('upgrades a bare label on an address that is not stored yet', () => {
    const db = openDatabase()
    db.exec(`
      INSERT INTO labels (ref, account_id, type, label)
      VALUES ('tx-1:1', 'acc-1', 'output', '[decoy] #kyc'),
             ('${CHANGE}', 'acc-1', 'addr', '[decoy] #kyc');
    `)

    cascadeTxLabel('acc-1', 'tx-1', 'Rent')

    expect(readLabels(db)).toMatchObject({
      [CHANGE]: '[decoy] Rent #kyc',
      'tx-1:1': '[decoy] Rent #kyc'
    })
  })
})
