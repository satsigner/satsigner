import type { ExplorerAddressData } from '@/types/explorer/address'
import { getExplorerAddressCounts } from '@/utils/explorerAddressCounts'

const TXID = 'aa'.repeat(32)

function makeData(
  overrides: Partial<ExplorerAddressData> = {}
): ExplorerAddressData {
  return {
    address: 'tb1qtest',
    confirmed: 0,
    source: 'backend',
    txids: [],
    unconfirmed: 0,
    utxos: [],
    ...overrides
  }
}

describe('getExplorerAddressCounts', () => {
  it('counts the listed coins and transactions without totals', () => {
    const data = makeData({
      txids: [TXID],
      utxos: [{ txid: TXID, value: 1, vout: 0 }]
    })
    expect(getExplorerAddressCounts(data)).toStrictEqual({
      txCount: 1,
      utxoCount: 1
    })
  })

  it('uses the reported totals when the coins could not be listed', () => {
    const data = makeData({
      fundedTxoCount: 127_300,
      spentTxoCount: 300,
      txCount: 127_100,
      txids: [TXID]
    })
    expect(getExplorerAddressCounts(data)).toStrictEqual({
      txCount: 127_100,
      utxoCount: 127_000
    })
  })

  it('reports no coins when everything received was spent', () => {
    const data = makeData({ fundedTxoCount: 2, spentTxoCount: 2, txCount: 3 })
    expect(getExplorerAddressCounts(data)).toStrictEqual({
      txCount: 3,
      utxoCount: 0
    })
  })
})
