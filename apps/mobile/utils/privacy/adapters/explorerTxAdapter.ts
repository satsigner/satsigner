/**
 * Adapter boundary: an explorer transaction (Esplora / Electrum / Core) → the
 * canonical analysis shape. Prevout values and addresses are only present when
 * the backend returned them; anything missing is marked unknown.
 */
import type { ExplorerTransaction } from '@/types/models/ExplorerTransaction'

import type {
  AnalysisInput,
  AnalysisOutput,
  AnalysisTx
} from '../analysisTypes'
import { scriptTypeOfAddress, scriptTypeOfScript } from './scriptType'

export type ExplorerTxStatus = {
  confirmed: boolean
  block_height?: number
  block_time?: number
}

const DEFAULT_VERSION = 2

export function toAnalysisExplorerTx(
  transaction: ExplorerTransaction,
  status?: ExplorerTxStatus
): AnalysisTx {
  return {
    fee: feeOf(transaction),
    locktime: transaction.locktime,
    size: transaction.size,
    status: status ?? { confirmed: false },
    txid: transaction.txid,
    version: transaction.version ?? DEFAULT_VERSION,
    vin: transaction.inputs.map(toAnalysisInput),
    vout: transaction.outputs.map(toAnalysisOutput),
    weight: transaction.weight
  }
}

/** Fee in sats when every input value is known, otherwise 0 (unknown). */
function feeOf(transaction: ExplorerTransaction) {
  const inputValues = transaction.inputs.map((input) => input.value)
  if (inputValues.some((value) => value === undefined)) {
    return 0
  }
  const inputTotal = inputValues.reduce<number>(
    (sum, value) => sum + (value ?? 0),
    0
  )
  const outputTotal = transaction.outputs.reduce(
    (sum, output) => sum + output.value,
    0
  )
  return Math.max(0, inputTotal - outputTotal)
}

function toAnalysisInput(
  input: ExplorerTransaction['inputs'][number]
): AnalysisInput {
  return {
    is_coinbase: input.isCoinbase,
    prevout:
      input.value === undefined
        ? null
        : {
            scriptpubkey: '',
            scriptpubkey_address: input.address ?? '',
            scriptpubkey_asm: '',
            scriptpubkey_type: scriptTypeOfAddress(input.address) ?? '',
            value: input.value
          },
    scriptsig: input.scriptSig,
    scriptsig_asm: '',
    sequence: input.sequence,
    txid: input.prevTxid,
    vout: input.prevVout,
    witness: input.witness
  }
}

function toAnalysisOutput(
  output: ExplorerTransaction['outputs'][number]
): AnalysisOutput {
  return {
    scriptpubkey: output.script,
    scriptpubkey_address: output.address,
    scriptpubkey_asm: '',
    scriptpubkey_type:
      scriptTypeOfAddress(output.address) ??
      scriptTypeOfScript(output.script) ??
      '',
    value: output.value
  }
}
