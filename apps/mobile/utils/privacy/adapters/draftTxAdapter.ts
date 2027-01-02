/**
 * Adapter boundary: an unsent draft in the transaction builder → the canonical
 * analysis transaction shape. Every input is an account UTXO, so prevout data
 * is complete apart from the script type, which is derived from the address.
 */
import type { Output } from '@/types/models/Output'
import type { Utxo } from '@/types/models/Utxo'

import type {
  AnalysisInput,
  AnalysisOutput,
  AnalysisTx
} from '../analysisTypes'
import { scriptTypeOfAddress } from './scriptType'

export type DraftSnapshot = {
  inputs: Map<string, Utxo>
  outputs: Output[]
  fee: number
  timeLock: number
  rbf: boolean
  vsize: number
}

const UNSIGNED_TX_ID = 'psbt-preview'
const DEFAULT_VERSION = 2
const SEQUENCE_RBF = 0xff_ff_ff_fd
const SEQUENCE_FINAL = 0xff_ff_ff_ff

export function toAnalysisDraftTx(draft: DraftSnapshot): AnalysisTx {
  return {
    fee: draft.fee,
    locktime: draft.timeLock,
    size: draft.vsize,
    status: { confirmed: false },
    txid: UNSIGNED_TX_ID,
    version: DEFAULT_VERSION,
    vin: [...draft.inputs.values()].map((utxo) =>
      toAnalysisInput(utxo, draft.rbf)
    ),
    vout: draft.outputs.map(toAnalysisOutput),
    weight: draft.vsize * 4
  }
}

function toAnalysisInput(utxo: Utxo, rbf: boolean): AnalysisInput {
  return {
    is_coinbase: false,
    prevout: {
      scriptpubkey: '',
      scriptpubkey_address: utxo.addressTo ?? '',
      scriptpubkey_asm: '',
      scriptpubkey_type: scriptTypeOfAddress(utxo.addressTo) ?? '',
      value: utxo.value
    },
    scriptsig: '',
    scriptsig_asm: '',
    sequence: rbf ? SEQUENCE_RBF : SEQUENCE_FINAL,
    txid: utxo.txid,
    vout: utxo.vout
  }
}

function toAnalysisOutput(output: Output): AnalysisOutput {
  return {
    scriptpubkey: '',
    scriptpubkey_address: output.to,
    scriptpubkey_asm: '',
    scriptpubkey_type: scriptTypeOfAddress(output.to) ?? '',
    value: output.amount
  }
}
