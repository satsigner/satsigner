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

type TraversalFrame = {
  expanded: boolean
  txid: string
}

/**
 * Trace a transaction backward through wallet history to the origin receive
 * txid(s) that funded it.
 *
 * - A `receive` transaction resolves to itself.
 * - A `send` transaction resolves to the union of its known parent inputs.
 * - Unknown parent txids outside wallet history are ignored safely.
 * - Cycles in malformed graphs are broken via the `visiting` set.
 * - Uses an explicit traversal stack so deep acyclic chains never overflow.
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

  const stack: TraversalFrame[] = [{ expanded: false, txid: startTxid }]

  while (stack.length > 0) {
    const frame = stack.pop()
    if (!frame) {
      continue
    }
    const { expanded, txid } = frame

    if (expanded) {
      const tx = txById.get(txid)
      const sources = new Set<string>()
      for (const input of tx?.vin ?? []) {
        const prevTxid = input.previousOutput?.txid
        if (!prevTxid) {
          continue
        }
        const parentSources = memo.get(prevTxid)
        if (!parentSources) {
          continue
        }
        for (const receiveTxid of parentSources) {
          sources.add(receiveTxid)
        }
      }
      visiting.delete(txid)
      memo.set(txid, sources)
      continue
    }

    if (memo.has(txid) || visiting.has(txid)) {
      continue
    }

    const tx = txById.get(txid)
    if (!tx) {
      continue
    }

    if (tx.type === 'receive') {
      memo.set(txid, new Set([tx.id]))
      continue
    }

    visiting.add(txid)
    stack.push({ expanded: true, txid })

    for (const input of tx.vin ?? []) {
      const prevTxid = input.previousOutput?.txid
      if (!prevTxid || memo.has(prevTxid) || visiting.has(prevTxid)) {
        continue
      }
      stack.push({ expanded: false, txid: prevTxid })
    }
  }

  return memo.get(startTxid) ?? new Set<string>()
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

  const sourceReceiveTxids = [...allReceiveTxids].toSorted()
  const receiveCount = sourceReceiveTxids.length

  return {
    linksReceives: receiveCount > 1,
    receiveCount,
    sourceReceiveTxids
  }
}
