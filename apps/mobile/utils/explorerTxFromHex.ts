import { hex } from '@scure/base'

import type {
  ExplorerTransaction,
  ExplorerTxInput,
  ExplorerTxOutput
} from '@/types/models/ExplorerTransaction'
import type { Network } from '@/types/settings/blockchain'
import { bitcoinjsNetwork } from '@/utils/bitcoin'
import { TxDecoded } from '@/utils/txDecoded'

/** Wire-order outpoint hash → explorer txid (Hermes: no TypedArray#toReversed). */
function outpointHashBytesToTxid(hash: Uint8Array): string {
  // eslint-disable-next-line unicorn/no-array-reverse -- Hermes lacks TypedArray#toReversed
  return Buffer.from(hash).reverse().toString('hex')
}

export function explorerTxFromHex(
  rawHex: string,
  network: Network
): ExplorerTransaction {
  const tx = TxDecoded.fromHex(rawHex.trim())
  const outputNetwork = bitcoinjsNetwork(network)

  const inputs: ExplorerTxInput[] = tx.ins.map((inp) => ({
    isCoinbase: tx.isCoinbase(),
    prevTxid: outpointHashBytesToTxid(inp.hash),
    prevVout: inp.index,
    scriptSig: hex.encode(inp.script),
    sequence: inp.sequence,
    witness: inp.witness.map((w) => hex.encode(w))
  }))

  const outputs: ExplorerTxOutput[] = tx.outs.map((out, i) => ({
    // Empty for scripts without an address form, such as OP_RETURN.
    address: tx.generateOutputScriptAddress(i, outputNetwork) || undefined,
    index: i,
    script: hex.encode(out.script),
    value: Number(out.value)
  }))

  return {
    hex: rawHex.trim(),
    inputs,
    isCoinbase: tx.isCoinbase(),
    isSegwit: tx.hasWitnesses(),
    locktime: tx.locktime,
    outputs,
    size: tx.byteLength(),
    txid: tx.getId(),
    version: tx.version,
    vsize: tx.virtualSize(),
    weight: tx.weight()
  }
}
