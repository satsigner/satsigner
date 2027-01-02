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

function collectSourceReceiveTxids(
  txById: ReadonlyMap<string, LinkedReceiveTx>,
  startTxids: Iterable<string>,
  target: Set<string>,
  visited = new Set<string>(),
  memo?: ReadonlyMap<string, Set<string>>,
  visiting?: ReadonlySet<string>
): void {
  const stack: string[] = []
  for (const txid of startTxids) {
    if (!visited.has(txid) && !visiting?.has(txid)) {
      stack.push(txid)
    }
  }

  while (stack.length > 0) {
    const txid = stack.pop()
    if (!txid || visited.has(txid) || visiting?.has(txid)) {
      continue
    }

    const cached = memo?.get(txid)
    if (cached) {
      visited.add(txid)
      for (const receiveTxid of cached) {
        target.add(receiveTxid)
      }
      continue
    }

    const tx = txById.get(txid)
    if (!tx) {
      continue
    }

    visited.add(txid)

    if (tx.type === 'receive') {
      target.add(tx.id)
      continue
    }

    for (const input of tx.vin ?? []) {
      const prevTxid = input.previousOutput?.txid
      if (!prevTxid || visited.has(prevTxid) || visiting?.has(prevTxid)) {
        continue
      }
      stack.push(prevTxid)
    }
  }
}

/**
 * Trace a transaction backward through wallet history to the origin receive
 * txid(s) that funded it.
 *
 * - A `receive` transaction resolves to itself.
 * - A `send` transaction resolves to the union of its known parent inputs.
 * - Unknown parent txids outside wallet history are ignored safely.
 * - Cycles in malformed graphs are broken via `visited` and `visiting`.
 * - Uses an explicit traversal stack so deep acyclic chains never overflow.
 * - Only caches the requested `startTxid` to avoid copying full ancestry sets
 *   into every ancestor's cache entry.
 */
export function findSourceReceiveTxids(
  txById: ReadonlyMap<string, LinkedReceiveTx>,
  startTxid: string,
  memo = new Map<string, Set<string>>(),
  visiting = new Set<string>()
): Set<string> {
  const initialCached = memo.get(startTxid)
  if (initialCached) {
    return initialCached
  }

  if (visiting.has(startTxid) || !txById.has(startTxid)) {
    return new Set<string>()
  }

  const sources = new Set<string>()
  collectSourceReceiveTxids(
    txById,
    [startTxid],
    sources,
    new Set<string>(),
    memo,
    visiting
  )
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

  const allReceiveTxids = new Set<string>()
  const visited = new Set<string>()
  const startTxids: string[] = []
  for (const utxo of selectedUtxos) {
    startTxids.push(utxo.txid)
  }

  collectSourceReceiveTxids(txById, startTxids, allReceiveTxids, visited)

  const sourceReceiveTxids = [...allReceiveTxids].toSorted()
  const receiveCount = sourceReceiveTxids.length

  return {
    linksReceives: receiveCount > 1,
    receiveCount,
    sourceReceiveTxids
  }
}
