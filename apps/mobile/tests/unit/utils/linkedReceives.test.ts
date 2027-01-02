import {
  analyzeLinkedReceives,
  findSourceReceiveTxids
} from '@/utils/linkedReceives'
import type { LinkedReceiveTx } from '@/utils/linkedReceives'

function makeTx(
  id: string,
  type: 'receive' | 'send',
  prevTxids: string[] = []
): LinkedReceiveTx {
  return {
    id,
    type,
    vin: prevTxids.map((txid) => ({ previousOutput: { txid } }))
  }
}

describe('linkedReceives', () => {
  it('returns zero receives when no UTXOs are selected', () => {
    const result = analyzeLinkedReceives([makeTx('rx-a', 'receive')], [])
    expect(result).toStrictEqual({
      linksReceives: false,
      receiveCount: 0,
      sourceReceiveTxids: []
    })
  })

  it('does not warn for a single receive UTXO', () => {
    const result = analyzeLinkedReceives(
      [makeTx('rx-a', 'receive')],
      [{ txid: 'rx-a' }]
    )
    expect(result).toStrictEqual({
      linksReceives: false,
      receiveCount: 1,
      sourceReceiveTxids: ['rx-a']
    })
  })

  it('does not warn when multiple selected UTXOs come from the same receive', () => {
    const result = analyzeLinkedReceives(
      [makeTx('rx-a', 'receive')],
      [{ txid: 'rx-a' }, { txid: 'rx-a' }]
    )
    expect(result).toStrictEqual({
      linksReceives: false,
      receiveCount: 1,
      sourceReceiveTxids: ['rx-a']
    })
  })

  it('warns when selected UTXOs come from separate receives', () => {
    const result = analyzeLinkedReceives(
      [makeTx('rx-b', 'receive'), makeTx('rx-a', 'receive')],
      [{ txid: 'rx-b' }, { txid: 'rx-a' }]
    )
    expect(result).toStrictEqual({
      linksReceives: true,
      receiveCount: 2,
      sourceReceiveTxids: ['rx-a', 'rx-b']
    })
  })

  it('traces change outputs back through multi-hop sends', () => {
    const txs = [
      makeTx('rx-a', 'receive'),
      makeTx('rx-b', 'receive'),
      makeTx('send-1', 'send', ['rx-a']),
      makeTx('send-2', 'send', ['send-1'])
    ]
    const result = analyzeLinkedReceives(txs, [
      { txid: 'send-2' },
      { txid: 'rx-b' }
    ])
    expect(result).toStrictEqual({
      linksReceives: true,
      receiveCount: 2,
      sourceReceiveTxids: ['rx-a', 'rx-b']
    })
  })

  it('warns for a single change UTXO that already merged two receives', () => {
    const txs = [
      makeTx('rx-a', 'receive'),
      makeTx('rx-b', 'receive'),
      makeTx('merge-tx', 'send', ['rx-a', 'rx-b'])
    ]
    const result = analyzeLinkedReceives(txs, [{ txid: 'merge-tx' }])
    expect(result).toStrictEqual({
      linksReceives: true,
      receiveCount: 2,
      sourceReceiveTxids: ['rx-a', 'rx-b']
    })
  })

  it('handles cycles in malformed transaction history safely', () => {
    const txs = [
      makeTx('tx-1', 'send', ['tx-2']),
      makeTx('tx-2', 'send', ['tx-1'])
    ]
    const byId = new Map(txs.map((tx) => [tx.id, tx]))
    expect(findSourceReceiveTxids(byId, 'tx-1')).toStrictEqual(new Set())
    expect(analyzeLinkedReceives(txs, [{ txid: 'tx-1' }])).toStrictEqual({
      linksReceives: false,
      receiveCount: 0,
      sourceReceiveTxids: []
    })
  })

  it('ignores unknown parent txids outside wallet history', () => {
    const txs = [
      makeTx('rx-a', 'receive'),
      makeTx('send-1', 'send', ['unknown-parent', 'rx-a'])
    ]
    const result = analyzeLinkedReceives(txs, [{ txid: 'send-1' }])
    expect(result).toStrictEqual({
      linksReceives: false,
      receiveCount: 1,
      sourceReceiveTxids: ['rx-a']
    })
  })

  it('exposes only privacy-safe fields (no amounts or labels)', () => {
    const result = analyzeLinkedReceives(
      [makeTx('rx-a', 'receive'), makeTx('rx-b', 'receive')],
      [{ txid: 'rx-a' }, { txid: 'rx-b' }]
    )
    expect(Object.keys(result).toSorted()).toStrictEqual([
      'linksReceives',
      'receiveCount',
      'sourceReceiveTxids'
    ])
  })
  it('traces deep acyclic chains without overflowing the call stack', () => {
    const depth = 5000
    const txs: LinkedReceiveTx[] = [makeTx('rx-root', 'receive')]
    let prev = 'rx-root'
    for (let i = 1; i <= depth; i += 1) {
      const id = `send-${i}`
      txs.push(makeTx(id, 'send', [prev]))
      prev = id
    }
    const result = analyzeLinkedReceives(txs, [{ txid: prev }])
    expect(result).toStrictEqual({
      linksReceives: false,
      receiveCount: 1,
      sourceReceiveTxids: ['rx-root']
    })
  })
})
