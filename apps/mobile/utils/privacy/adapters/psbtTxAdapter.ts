/**
 * Adapter boundary: a proposal PSBT (not on chain yet, possibly carrying
 * inputs that are not the sender's) → the canonical analysis shape. Prevout
 * data comes from the PSBT itself; anything the PSBT does not carry is marked
 * unknown, so the heuristics stay silent instead of guessing.
 */
import * as bitcoinjs from 'bitcoinjs-lib'

import type { Network } from '@/types/settings/blockchain'

import type {
  AnalysisInput,
  AnalysisOutput,
  AnalysisTx
} from '../analysisTypes'
import { scriptTypeOfAddress, scriptTypeOfScript } from './scriptType'

const DEFAULT_VERSION = 2
const PSBT_PREVIEW_TXID = 'psbt-proposal'
const SEQUENCE_FINAL = 0xff_ff_ff_ff

const INPUT_VBYTES: Record<string, number> = {
  p2pkh: 148,
  p2sh: 91,
  p2tr: 58,
  v0_p2wpkh: 68,
  v0_p2wsh: 104,
  v1_p2tr: 58
}

const OUTPUT_VBYTES: Record<string, number> = {
  op_return: 43,
  p2pkh: 34,
  p2sh: 32,
  v0_p2wpkh: 31,
  v0_p2wsh: 43,
  v1_p2tr: 43
}

const BASE_VBYTES = 11

const BITCOINJS_NETWORK: Record<string, bitcoinjs.Network> = {
  bitcoin: bitcoinjs.networks.bitcoin,
  mainnet: bitcoinjs.networks.bitcoin,
  signet: bitcoinjs.networks.testnet,
  testnet: bitcoinjs.networks.testnet
}

export function toAnalysisPsbtTx(
  psbtBase64: string,
  network?: Network
): AnalysisTx | null {
  const psbt = parsePsbt(psbtBase64)
  if (!psbt) {
    return null
  }

  const bitcoinNetwork =
    BITCOINJS_NETWORK[network ?? 'bitcoin'] ?? bitcoinjs.networks.bitcoin
  const vin = psbt.txInputs.map((input, index) =>
    toAnalysisInput(psbt, input, index, bitcoinNetwork)
  )
  const vout = psbt.txOutputs.map((output) =>
    toAnalysisOutput(output, bitcoinNetwork)
  )

  return {
    fee: feeOf(vin, vout),
    locktime: psbt.locktime,
    size: estimateVsize(vin, vout),
    status: { confirmed: false },
    txid: PSBT_PREVIEW_TXID,
    version: psbt.version ?? DEFAULT_VERSION,
    vin,
    vout,
    weight: estimateVsize(vin, vout) * 4
  }
}

function parsePsbt(psbtBase64: string) {
  try {
    return bitcoinjs.Psbt.fromBase64(psbtBase64)
  } catch {
    return null
  }
}

function toAnalysisInput(
  psbt: bitcoinjs.Psbt,
  input: bitcoinjs.PsbtTxInput,
  index: number,
  network: bitcoinjs.Network
): AnalysisInput {
  const prevout = prevoutOf(psbt, index, network)

  return {
    is_coinbase: false,
    prevout,
    scriptsig: '',
    scriptsig_asm: '',
    sequence: input.sequence ?? SEQUENCE_FINAL,
    txid: txidOf(input.hash),
    vout: input.index,
    witness: psbtWitnessOf(psbt, index)
  }
}

function psbtWitnessOf(psbt: bitcoinjs.Psbt, index: number) {
  const witness = psbt.data.inputs[index]?.finalScriptWitness
  if (!witness) {
    return undefined
  }
  return witnessStack(witness)
}

/** Split a serialized witness (count, then length-prefixed items) into hex items. */
function witnessStack(serialized: Uint8Array) {
  const items: string[] = []
  let offset = 1
  while (offset < serialized.length) {
    const length = serialized[offset]
    if (length === undefined) {
      break
    }
    offset += 1
    items.push(
      Buffer.from(serialized.slice(offset, offset + length)).toString('hex')
    )
    offset += length
  }
  return items
}

/** PSBT input hashes are little-endian: reverse the bytes for the txid. */
function txidOf(hash: Buffer | Uint8Array) {
  const bytes = Buffer.from(hash)
  // eslint-disable-next-line unicorn/no-array-reverse -- Hermes lacks TypedArray#toReversed
  return bytes.reverse().toString('hex')
}

type ResolvedPrevout = NonNullable<AnalysisInput['prevout']>

function prevoutOf(
  psbt: bitcoinjs.Psbt,
  index: number,
  network: bitcoinjs.Network
): ResolvedPrevout | null {
  const witnessUtxo = psbt.data.inputs[index]?.witnessUtxo
  if (!witnessUtxo) {
    return null
  }

  const scriptHex = Buffer.from(witnessUtxo.script).toString('hex')
  return {
    scriptpubkey: scriptHex,
    scriptpubkey_address: addressOf(witnessUtxo.script, network) ?? '',
    scriptpubkey_asm: '',
    scriptpubkey_type: scriptTypeOfScript(scriptHex) ?? '',
    value: Number(witnessUtxo.value)
  }
}

function toAnalysisOutput(
  output: bitcoinjs.PsbtTxOutput,
  network: bitcoinjs.Network
): AnalysisOutput {
  const scriptHex = Buffer.from(output.script).toString('hex')
  const address = addressOf(output.script, network)

  return {
    scriptpubkey: scriptHex,
    scriptpubkey_address: address,
    scriptpubkey_asm: '',
    scriptpubkey_type:
      scriptTypeOfAddress(address) ?? scriptTypeOfScript(scriptHex) ?? '',
    value: Number(output.value)
  }
}

function addressOf(script: Buffer | Uint8Array, network: bitcoinjs.Network) {
  try {
    return bitcoinjs.address.fromOutputScript(Buffer.from(script), network)
  } catch {
    return undefined
  }
}

function feeOf(vin: AnalysisInput[], vout: AnalysisOutput[]) {
  const known = vin.every((input) => input.prevout !== null)
  if (!known) {
    return 0
  }

  const inputTotal = vin.reduce(
    (sum, input) => sum + (input.prevout?.value ?? 0),
    0
  )
  const outputTotal = vout.reduce((sum, output) => sum + output.value, 0)

  return Math.max(0, inputTotal - outputTotal)
}

/** Estimated vsize of the signed transaction, from the script types it moves. */
function estimateVsize(vin: AnalysisInput[], vout: AnalysisOutput[]) {
  const inputVbytes = vin.reduce(
    (sum, input) =>
      sum + (INPUT_VBYTES[input.prevout?.scriptpubkey_type ?? ''] ?? 68),
    0
  )
  const outputVbytes = vout.reduce(
    (sum, output) => sum + (OUTPUT_VBYTES[output.scriptpubkey_type] ?? 31),
    0
  )
  return BASE_VBYTES + inputVbytes + outputVbytes
}
