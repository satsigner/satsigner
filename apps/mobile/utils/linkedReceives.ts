export type LinkedReceiveTx = {
  id: string
  type: 'send' | 'receive'
  vin?: readonly {
    previousOutput?: {
      txid?: string
    }
  }[]
}

export type LinkedReceiveUtxo = {
  txid: string
}

export type LinkedReceivesWarning = {
  linksReceives: boolean
  receiveCount: number
  sourceReceiveTxids: string[]
}

/**
 * Trace a transaction backward through wallet history to the origin receive
 * txid(s) that funded it.
 *
 * - A `receive` transaction resolves to itself.
 * - A `send` transaction resolves to the union of its known parent inputs.
 * - Unknown parent txids outside wallet history are ignored safely.
 * - Cycles in malformed graphs are broken via the `visiting` set.
 */
export function findSourceReceiveTxids(
  txById: ReadonlyMap<string, LinkedReceiveTx>,
  startTxid: string,
  memo: Map<string, Set<string>> = new Map(),
  visiting: Set<string> = new Set()
): Set<string> {
  const cached = memo.get(startTxid)
  if (cached) {
    return cached
  }
  if (visiting.has(startTxid)) {
    return new Set()
  }

  const tx = txById.get(startTxid)
  if (!tx) {
    return new Set()
  }
  if (tx.type === 'receive') {
    const self = new Set([tx.id])
    memo.set(startTxid, self)
    return self
  }

  visiting.add(startTxid)
  const sources = new Set<string>()
  for (const input of tx.vin ?? []) {
    const prevTxid = input.previousOutput?.txid
    if (!prevTxid) {
      continue
    }
    const parentSources = findSourceReceiveTxids(
      txById,
      prevTxid,
      memo,
      visiting
    )
    for (const receiveTxid of parentSources) {
      sources.add(receiveTxid)
    }
  }
  visiting.delete(startTxid)
  memo.set(startTxid, sources)
  return sources
}

/**
 * Determine whether the selected UTXOs trace back to more than one separate
 * receive transaction.
 *
 * Deliberately returns only counts and txids (no amounts, addresses, or labels)
 * so callers stay safe in privacy mode.
 */
export function analyzeLinkedReceives(
  transactions: readonly LinkedReceiveTx[],
  selectedUtxos: Iterable<LinkedReceiveUtxo>
): LinkedReceivesWarning {
  const txById = new Map<string, LinkedReceiveTx>()
  for (const tx of transactions) {
    txById.set(tx.id, tx)
  }

  const memo = new Map<string, Set<string>>()
  const allReceiveTxids = new Set<string>()

  for (const utxo of selectedUtxos) {
    const sources = findSourceReceiveTxids(txById, utxo.txid, memo)
    for (const receiveTxid of sources) {
      allReceiveTxids.add(receiveTxid)
    }
  }

  const sourceReceiveTxids = [...allReceiveTxids].sort()
  const receiveCount = sourceReceiveTxids.length

  return {
    linksReceives: receiveCount > 1,
    receiveCount,
    sourceReceiveTxids
  }
}
