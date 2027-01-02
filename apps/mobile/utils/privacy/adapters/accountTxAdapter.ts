/**
 * Adapter boundary: Satsigner's `Transaction` model → the canonical analysis
 * transaction shape the privacy heuristics read.
 *
 * Satsigner stores inputs with only their outpoint, so the prevout (value,
 * address, script type) is resolved from the account's own transactions and
 * UTXOs. Anything that cannot be resolved locally is marked unknown — never
 * guessed — so the heuristics skip it instead of producing false positives.
 */
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'

import type {
  AnalysisInput,
  AnalysisOutput,
  AnalysisTx
} from '../analysisTypes'
import { scriptTypeOfAddress, scriptTypeOfScript } from './scriptType'

export type PrevoutSource = {
  transactions?: Transaction[]
  utxos?: Utxo[]
  /** Prebuilt index of `transactions`, when mapping many transactions. */
  transactionsById?: Map<string, Transaction>
}

const DEFAULT_VERSION = 2
const SCRIPT_NUMBER_BASE = 16
const MILLISECONDS_PER_SECOND = 1000

type ResolvedPrevout = NonNullable<AnalysisInput['prevout']>

export function toAnalysisTx(
  transaction: Transaction,
  source?: PrevoutSource
): AnalysisTx {
  const transactionsById =
    source?.transactionsById ?? indexTransactions(source?.transactions)

  return {
    fee: transaction.fee ?? 0,
    locktime: transaction.lockTimeEnabled ? (transaction.lockTime ?? 0) : 0,
    size: transaction.size ?? 0,
    status: {
      block_height: transaction.blockHeight,
      block_time: transaction.timestamp
        ? Math.floor(transaction.timestamp.getTime() / MILLISECONDS_PER_SECOND)
        : undefined,
      confirmed: transaction.blockHeight !== undefined
    },
    txid: transaction.id,
    version: transaction.version ?? DEFAULT_VERSION,
    vin: transaction.vin.map((input) =>
      toAnalysisInput(input, transaction, transactionsById, source?.utxos)
    ),
    vout: transaction.vout.map(toAnalysisOutput),
    weight: transaction.weight ?? 0
  }
}

export function indexTransactions(transactions: Transaction[] | undefined) {
  return new Map((transactions ?? []).map((tx) => [tx.id, tx]))
}

type TransactionInput = Transaction['vin'][number]

function toAnalysisInput(
  input: TransactionInput,
  transaction: Transaction,
  transactionsById: Map<string, Transaction>,
  utxos: Utxo[] | undefined
): AnalysisInput {
  const { txid, vout } = input.previousOutput

  return {
    is_coinbase: false,
    prevout: resolvePrevout(input, transaction, transactionsById, utxos),
    scriptsig: toHexString(input.scriptSig),
    scriptsig_asm: '',
    sequence: input.sequence,
    txid,
    vout,
    witness: input.witness.map(toHexString)
  }
}

function resolvePrevout(
  input: TransactionInput,
  transaction: Transaction,
  transactionsById: Map<string, Transaction>,
  utxos: Utxo[] | undefined
): ResolvedPrevout | null {
  const { txid, vout } = input.previousOutput

  const parent = transactionsById.get(txid)
  const parentOutput = parent?.vout[vout]
  if (parentOutput) {
    return toPrevout(
      parentOutput.address,
      parentOutput.value,
      parentOutput.script
    )
  }

  const utxo = utxos?.find((item) => item.txid === txid && item.vout === vout)
  if (utxo) {
    return toPrevout(utxo.addressTo, utxo.value, utxo.script)
  }

  if (input.value === undefined) {
    return null
  }

  return {
    scriptpubkey: '',
    scriptpubkey_address: '',
    scriptpubkey_asm: '',
    scriptpubkey_type: '',
    value: input.value
  }
}

function toPrevout(
  address: string | undefined,
  value: number,
  script: string | number[] | undefined
): ResolvedPrevout {
  return {
    scriptpubkey: toHexString(script),
    scriptpubkey_address: address ?? '',
    scriptpubkey_asm: '',
    scriptpubkey_type:
      scriptTypeOfAddress(address) ?? scriptTypeOfScript(script) ?? '',
    value
  }
}

type TransactionOutput = Transaction['vout'][number]

function toAnalysisOutput(output: TransactionOutput): AnalysisOutput {
  return {
    scriptpubkey: toHexString(output.script),
    scriptpubkey_address: output.address || undefined,
    scriptpubkey_asm: '',
    scriptpubkey_type:
      scriptTypeOfAddress(output.address) ??
      scriptTypeOfScript(output.script) ??
      '',
    value: output.value
  }
}

function toHexString(value: string | number[] | undefined) {
  if (!value) {
    return ''
  }
  if (typeof value === 'string') {
    return value
  }
  return value
    .map((byte) => byte.toString(SCRIPT_NUMBER_BASE).padStart(2, '0'))
    .join('')
}
