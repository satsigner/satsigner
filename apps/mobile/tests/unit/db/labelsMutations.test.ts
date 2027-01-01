import { runTransaction } from '@/db/connection'
import { cascadeTxLabel } from '@/db/mutations/labels'

jest.mock<typeof import('@/db/connection')>('@/db/connection', () => ({
  getDb: jest.fn(),
  runTransaction: jest.fn()
}))

describe('cascadeTxLabel', () => {
  const execute = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(runTransaction).mockImplementation((cb) => {
      cb({ execute })
    })
  })

  it('upgrades tagged, repeated, and decoy bare change labels while preserving role and tags', () => {
    execute.mockImplementation((sql: string) => {
      if (sql.includes("WHERE l.account_id = ? AND l.type = 'output'")) {
        return {
          rows: {
            _array: [
              { label: '[change] #kyc', output_index: 1, ref: 'tx-1:1' },
              { label: '[decoy] #cold', output_index: 2, ref: 'tx-1:2' },
              {
                label: '[change], [change] #vault',
                output_index: 3,
                ref: 'tx-1:3'
              },
              {
                label: '[change] Existing context',
                output_index: 4,
                ref: 'tx-1:4'
              }
            ]
          },
          rowsAffected: 0
        }
      }
      if (sql.includes("WHERE l.account_id = ? AND l.type = 'addr'")) {
        return {
          rows: {
            _array: [
              { label: '[change] #kyc', ref: 'bc1qchg1' },
              { label: '[decoy] #cold', ref: 'bc1qdecoy' },
              { label: '[change] Existing context', ref: 'bc1qchg4' }
            ]
          },
          rowsAffected: 0
        }
      }
      return { rows: { _array: [] }, rowsAffected: 0 }
    })

    cascadeTxLabel('acc-1', 'tx-1', 'Rent #monthly')

    const labelUpdates = execute.mock.calls
      .filter(
        ([sql]) =>
          typeof sql === 'string' &&
          sql.startsWith('UPDATE labels SET label = ?')
      )
      .map(([, params]) => params)

    expect(labelUpdates).toStrictEqual([
      ['[change] Rent #monthly #kyc', 'acc-1', 'tx-1:1'],
      ['[decoy] Rent #monthly #cold', 'acc-1', 'tx-1:2'],
      ['[change] Rent #monthly #vault', 'acc-1', 'tx-1:3'],
      ['[change] Rent #monthly #kyc', 'acc-1', 'bc1qchg1'],
      ['[decoy] Rent #monthly #cold', 'acc-1', 'bc1qdecoy']
    ])

    const utxoUpdates = execute.mock.calls
      .filter(
        ([sql]) =>
          typeof sql === 'string' &&
          sql.includes('WHERE account_id = ? AND txid = ? AND vout = ?')
      )
      .map(([, params]) => params)

    expect(utxoUpdates).toStrictEqual([
      ['[change] Rent #monthly #kyc', 'acc-1', 'tx-1', 1],
      ['[decoy] Rent #monthly #cold', 'acc-1', 'tx-1', 2],
      ['[change] Rent #monthly #vault', 'acc-1', 'tx-1', 3]
    ])

    const addrUpdates = execute.mock.calls
      .filter(
        ([sql]) =>
          typeof sql === 'string' &&
          sql.includes('WHERE account_id = ? AND address = ?')
      )
      .map(([, params]) => params)

    expect(addrUpdates).toStrictEqual([
      ['[change] Rent #monthly #kyc', 'acc-1', 'bc1qchg1'],
      ['[decoy] Rent #monthly #cold', 'acc-1', 'bc1qdecoy']
    ])
  })
})
