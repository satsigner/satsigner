import ecc from '@bitcoinerlab/secp256k1'
import * as bitcoinjs from 'bitcoinjs-lib'

import {
  COMPRESSED_PUBKEY_EVEN_Y_PREFIX,
  COMPRESSED_PUBKEY_PREFIX_BYTES,
  DUST_LIMIT
} from '@/constants/btc'
import {
  MIN_SWEEP_FEE_RATE,
  SWEEP_DEFAULT_OUTPUT_VBYTES,
  SWEEP_EMPTY_WITNESS_VBYTES,
  SWEEP_INPUT_VBYTES,
  SWEEP_OUTPUT_OVERHEAD_VBYTES,
  SWEEP_TX_BASE_VBYTES,
  SWEEP_UNCOMPRESSED_P2PKH_INPUT_VBYTES
} from '@/constants/wifSweep'
import { t } from '@/locales'
import type { Account } from '@/types/models/Account'
import type { ScriptVersionType } from '@/types/models/Script'
import type { WifDecodeResult } from '@/types/models/Wif'
import type {
  SignedSweepTransaction,
  SweepCandidateAddress,
  SweepEstimate,
  SweepKeyScan,
  SweepScriptType,
  SweepUtxo,
  WifSweepRequest
} from '@/types/models/WifSweep'
import type { Network } from '@/types/settings/blockchain'
import { bitcoinjsNetwork } from '@/utils/bitcoin'
import { InvalidInputError } from '@/utils/errors'
import { getOutputVbytes } from '@/utils/transaction'
import { requireDecodedWif } from '@/utils/wif'

bitcoinjs.initEccLib(ecc)

type WifSweepRequestDraft = Omit<
  WifSweepRequest,
  'compressed' | 'destinationAccount' | 'privateKeyHex'
> & {
  decoded: WifDecodeResult
  destinationAccount: Account | undefined
}

type SweepEstimateParams = {
  utxos: readonly Pick<SweepUtxo, 'scriptType' | 'value'>[]
  compressed: boolean
  outputVbytes: number
  feeRateSatPerVb: number
}

type BuildSweepTransactionParams = {
  utxos: readonly SweepUtxo[]
  privateKeyHex: string
  compressed: boolean
  destinationAddress: string
  feeRateSatPerVb: number
  network: Network
}

export function sweepOutputVbytes(
  destinationAddress: string,
  network: Network
): number {
  try {
    const script = bitcoinjs.address.toOutputScript(
      destinationAddress,
      bitcoinjsNetwork(network)
    )
    return SWEEP_OUTPUT_OVERHEAD_VBYTES + script.length
  } catch {
    return SWEEP_DEFAULT_OUTPUT_VBYTES
  }
}

// Previews run before a receive address is reserved, so they price the
// destination account's script. An unknown script is priced as the largest
// output, so the preview never promises more than the sweep pays.
export function sweepOutputVbytesForScript(
  scriptVersion: ScriptVersionType | undefined
): number {
  return scriptVersion
    ? getOutputVbytes(scriptVersion)
    : SWEEP_DEFAULT_OUTPUT_VBYTES
}

export function deriveSweepCandidateAddresses(
  privateKeyHex: string,
  compressed: boolean,
  network: Network
): SweepCandidateAddress[] {
  const privateKey = Uint8Array.from(Buffer.from(privateKeyHex, 'hex'))
  if (!ecc.isPrivate(privateKey)) {
    return []
  }

  const bjsNetwork = bitcoinjsNetwork(network)
  const candidates: SweepCandidateAddress[] = []

  const p2pkhPubkey = ecc.pointFromScalar(privateKey, compressed)
  if (!p2pkhPubkey) {
    return []
  }
  const p2pkh = bitcoinjs.payments.p2pkh({
    network: bjsNetwork,
    pubkey: Buffer.from(p2pkhPubkey)
  })
  if (p2pkh.address && p2pkh.output) {
    candidates.push({
      address: p2pkh.address,
      outputScript: p2pkh.output,
      scriptType: 'P2PKH'
    })
  }

  if (!compressed) {
    return candidates
  }

  const compressedPubkey = Buffer.from(p2pkhPubkey)

  const p2wpkh = bitcoinjs.payments.p2wpkh({
    network: bjsNetwork,
    pubkey: compressedPubkey
  })
  const p2shP2wpkh = bitcoinjs.payments.p2sh({
    network: bjsNetwork,
    redeem: p2wpkh
  })
  if (p2shP2wpkh.address && p2shP2wpkh.output && p2wpkh.output) {
    candidates.push({
      address: p2shP2wpkh.address,
      outputScript: p2shP2wpkh.output,
      redeemScript: p2wpkh.output,
      scriptType: 'P2SH-P2WPKH'
    })
  }

  if (p2wpkh.address && p2wpkh.output) {
    candidates.push({
      address: p2wpkh.address,
      outputScript: p2wpkh.output,
      scriptType: 'P2WPKH'
    })
  }

  const xOnlyPubkey = compressedPubkey.subarray(COMPRESSED_PUBKEY_PREFIX_BYTES)
  const p2tr = bitcoinjs.payments.p2tr({
    internalPubkey: xOnlyPubkey,
    network: bjsNetwork
  })
  if (p2tr.address && p2tr.output) {
    candidates.push({
      address: p2tr.address,
      outputScript: p2tr.output,
      scriptType: 'P2TR'
    })
  }

  return candidates
}

function estimateInputVbytes(
  scriptType: SweepScriptType,
  compressed: boolean
): number {
  if (scriptType === 'P2PKH' && !compressed) {
    return SWEEP_UNCOMPRESSED_P2PKH_INPUT_VBYTES
  }
  return SWEEP_INPUT_VBYTES[scriptType]
}

export function estimateSweepVbytes(
  utxos: readonly Pick<SweepUtxo, 'scriptType'>[],
  compressed: boolean,
  outputVbytes: number
): number {
  const inputsVbytes = utxos.reduce(
    (sum, utxo) => sum + estimateInputVbytes(utxo.scriptType, compressed),
    0
  )
  const legacyInputCount = utxos.filter(
    (utxo) => utxo.scriptType === 'P2PKH'
  ).length
  const emptyWitnessesVbytes =
    legacyInputCount < utxos.length
      ? legacyInputCount * SWEEP_EMPTY_WITNESS_VBYTES
      : 0
  return Math.ceil(
    SWEEP_TX_BASE_VBYTES + inputsVbytes + emptyWitnessesVbytes + outputVbytes
  )
}

export function computeSweepEstimate({
  utxos,
  compressed,
  outputVbytes,
  feeRateSatPerVb
}: SweepEstimateParams): SweepEstimate {
  if (utxos.length === 0) {
    return { ok: false, reason: 'empty', totalSats: 0 }
  }
  const totalSats = utxos.reduce((sum, utxo) => sum + utxo.value, 0)
  const vbytes = estimateSweepVbytes(utxos, compressed, outputVbytes)
  const feeSats = Math.ceil(vbytes * feeRateSatPerVb)
  const receiveSats = totalSats - feeSats
  if (receiveSats < DUST_LIMIT) {
    return { ok: false, reason: 'belowDust', totalSats }
  }
  return { feeSats, ok: true, receiveSats, totalSats, vbytes }
}

/** The scan, unless the key or the server changed since it was made. */
export function currentSweepScan(
  scan: SweepKeyScan | undefined,
  decoded: WifDecodeResult,
  serverUrl: string
): SweepKeyScan | undefined {
  if (!scan || !decoded.ok) {
    return undefined
  }
  const isCurrent =
    scan.privateKeyHex === decoded.privateKeyHex &&
    scan.compressed === decoded.compressed &&
    scan.serverUrl === serverUrl
  return isCurrent ? scan : undefined
}

export function isValidSweepFeeRate(feeRateSatPerVb: number) {
  return (
    Number.isFinite(feeRateSatPerVb) && feeRateSatPerVb >= MIN_SWEEP_FEE_RATE
  )
}

export function buildWifSweepRequest({
  decoded,
  destinationAccount,
  feeRateSatPerVb,
  network,
  server,
  utxos
}: WifSweepRequestDraft): WifSweepRequest {
  const { compressed, privateKeyHex } = requireDecodedWif(decoded)
  if (!destinationAccount) {
    throw new InvalidInputError(t('account.sweep.error.noDestination'))
  }
  if (!isValidSweepFeeRate(feeRateSatPerVb)) {
    throw new InvalidInputError(t('account.sweep.error.invalidFeeRate'))
  }
  if (utxos.length === 0) {
    throw new InvalidInputError(t('account.sweep.error.empty'))
  }
  return {
    compressed,
    destinationAccount,
    feeRateSatPerVb,
    network,
    privateKeyHex,
    server,
    utxos
  }
}

function createEcdsaSigner(
  privateKey: Uint8Array,
  compressed: boolean
): bitcoinjs.Signer {
  const pubkey = ecc.pointFromScalar(privateKey, compressed)
  if (!pubkey) {
    throw new Error('Invalid private key')
  }
  return {
    publicKey: Buffer.from(pubkey),
    sign(hash: Uint8Array): Uint8Array {
      return ecc.sign(hash, privateKey)
    }
  }
}

function createTaprootTweakedSigner(privateKey: Uint8Array): bitcoinjs.Signer {
  const compressedPubkey = ecc.pointFromScalar(privateKey, true)
  if (!compressedPubkey) {
    throw new Error('Invalid private key')
  }
  const normalizedPrivateKey =
    compressedPubkey[0] === COMPRESSED_PUBKEY_EVEN_Y_PREFIX
      ? privateKey
      : ecc.privateNegate(privateKey)
  const xOnlyPubkey = compressedPubkey.subarray(COMPRESSED_PUBKEY_PREFIX_BYTES)
  const tweak = bitcoinjs.crypto.taggedHash('TapTweak', xOnlyPubkey)
  const tweakedPrivateKey = ecc.privateAdd(normalizedPrivateKey, tweak)
  if (!tweakedPrivateKey) {
    throw new Error('Failed to tweak private key for Taproot')
  }
  const tweakedPubkey = ecc.pointFromScalar(tweakedPrivateKey, true)
  if (!tweakedPubkey) {
    throw new Error('Failed to derive tweaked Taproot public key')
  }
  return {
    publicKey: Buffer.from(tweakedPubkey),
    sign(hash: Uint8Array): Uint8Array {
      return ecc.sign(hash, tweakedPrivateKey)
    },
    signSchnorr(hash: Uint8Array): Uint8Array {
      return ecc.signSchnorr(hash, tweakedPrivateKey)
    }
  }
}

// A legacy signature does not commit to the amount it spends, and Esplora
// UTXO values are not verified: an understated value would go to the fee.
function verifiedNonWitnessUtxo({ rawTxHex, value, vout }: SweepUtxo): Buffer {
  if (!rawTxHex) {
    throw new Error('Missing previous transaction hex for P2PKH input')
  }
  const prevout = bitcoinjs.Transaction.fromHex(rawTxHex).outs[vout]
  if (!prevout || prevout.value !== BigInt(value)) {
    throw new Error('P2PKH input value does not match its previous transaction')
  }
  return Buffer.from(rawTxHex, 'hex')
}

export function buildSignedSweepTransaction({
  utxos,
  privateKeyHex,
  compressed,
  destinationAddress,
  feeRateSatPerVb,
  network
}: BuildSweepTransactionParams): SignedSweepTransaction {
  const estimate = computeSweepEstimate({
    compressed,
    feeRateSatPerVb,
    outputVbytes: sweepOutputVbytes(destinationAddress, network),
    utxos
  })
  if (!estimate.ok) {
    throw new Error(
      estimate.reason === 'empty'
        ? 'No UTXOs to sweep'
        : 'Balance is too small to cover the network fee'
    )
  }

  const privateKey = Uint8Array.from(Buffer.from(privateKeyHex, 'hex'))
  const bjsNetwork = bitcoinjsNetwork(network)
  const psbt = new bitcoinjs.Psbt({ network: bjsNetwork })

  const compressedPubkey = compressed
    ? ecc.pointFromScalar(privateKey, true)
    : null
  const xOnlyPubkey = compressedPubkey
    ? Buffer.from(compressedPubkey.subarray(COMPRESSED_PUBKEY_PREFIX_BYTES))
    : undefined

  for (const utxo of utxos) {
    if (utxo.scriptType === 'P2PKH') {
      psbt.addInput({
        hash: utxo.txid,
        index: utxo.vout,
        nonWitnessUtxo: verifiedNonWitnessUtxo(utxo)
      })
    } else if (utxo.scriptType === 'P2SH-P2WPKH') {
      if (!utxo.redeemScript) {
        throw new Error('Missing redeemScript for P2SH-P2WPKH input')
      }
      psbt.addInput({
        hash: utxo.txid,
        index: utxo.vout,
        redeemScript: utxo.redeemScript,
        witnessUtxo: {
          script: utxo.outputScript,
          value: BigInt(utxo.value)
        }
      })
    } else if (utxo.scriptType === 'P2WPKH') {
      psbt.addInput({
        hash: utxo.txid,
        index: utxo.vout,
        witnessUtxo: {
          script: utxo.outputScript,
          value: BigInt(utxo.value)
        }
      })
    } else if (utxo.scriptType === 'P2TR') {
      if (!xOnlyPubkey) {
        throw new Error('Uncompressed key cannot spend P2TR')
      }
      psbt.addInput({
        hash: utxo.txid,
        index: utxo.vout,
        tapInternalKey: xOnlyPubkey,
        witnessUtxo: {
          script: utxo.outputScript,
          value: BigInt(utxo.value)
        }
      })
    }
  }

  psbt.addOutput({
    address: destinationAddress,
    value: BigInt(estimate.receiveSats)
  })

  const ecdsaSigner = createEcdsaSigner(privateKey, compressed)
  const taprootSigner = compressed
    ? createTaprootTweakedSigner(privateKey)
    : undefined

  for (const [index, utxo] of utxos.entries()) {
    if (utxo.scriptType === 'P2TR') {
      if (!taprootSigner) {
        throw new Error('Uncompressed key cannot sign P2TR')
      }
      psbt.signInput(index, taprootSigner)
    } else {
      psbt.signInput(index, ecdsaSigner)
    }
  }

  psbt.finalizeAllInputs()
  const tx = psbt.extractTransaction()

  return {
    feeSats: estimate.feeSats,
    receiveSats: estimate.receiveSats,
    txHex: tx.toHex(),
    txid: tx.getId()
  }
}
