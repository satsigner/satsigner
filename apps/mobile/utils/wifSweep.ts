import ecc from '@bitcoinerlab/secp256k1'
import * as bitcoinjs from 'bitcoinjs-lib'

import { DUST_LIMIT } from '@/constants/btc'
import type { ScriptVersionType } from '@/types/models/Script'
import type { Network } from '@/types/settings/blockchain'
import { bitcoinjsNetwork } from '@/utils/bitcoin'

bitcoinjs.initEccLib(ecc)

export type SweepScriptType = Extract<
  ScriptVersionType,
  'P2PKH' | 'P2SH-P2WPKH' | 'P2WPKH' | 'P2TR'
>

export type SweepCandidateAddress = {
  scriptType: SweepScriptType
  address: string
  outputScript: Uint8Array
  redeemScript?: Uint8Array
}

export type SweepUtxo = {
  txid: string
  vout: number
  value: number
  scriptType: SweepScriptType
  address: string
  outputScript: Uint8Array
  redeemScript?: Uint8Array
  rawTxHex?: string
}

export type SweepEstimate =
  | {
      ok: true
      totalSats: number
      feeSats: number
      receiveSats: number
      vbytes: number
    }
  | { ok: false; reason: 'empty' | 'belowDust'; totalSats: number }

const TX_BASE_VBYTES = 10.5
const INPUT_VBYTES: Record<SweepScriptType, number> = {
  P2PKH: 148,
  'P2SH-P2WPKH': 91,
  P2TR: 58,
  P2WPKH: 68
}
const OUTPUT_VBYTES_P2TR = 43
const OUTPUT_VBYTES_P2WPKH = 31
const OUTPUT_VBYTES_P2SH = 32
const OUTPUT_VBYTES_P2PKH = 34
const OUTPUT_VBYTES_DEFAULT = 43
const COMPRESSED_PUBKEY_PREFIX_LENGTH = 1
const SECP256K1_PUBKEY_Y_EVEN = 0x02

export const MIN_SWEEP_FEE_RATE = 1

function estimateOutputVbytes(
  destinationAddress: string,
  network: Network
): number {
  try {
    const script = bitcoinjs.address.toOutputScript(
      destinationAddress,
      bitcoinjsNetwork(network)
    )
    if (script.length === 22) {
      return OUTPUT_VBYTES_P2WPKH
    }
    if (script.length === 34) {
      return OUTPUT_VBYTES_P2TR
    }
    if (script.length === 23) {
      return OUTPUT_VBYTES_P2SH
    }
    if (script.length === 25) {
      return OUTPUT_VBYTES_P2PKH
    }
    return OUTPUT_VBYTES_DEFAULT
  } catch {
    return OUTPUT_VBYTES_DEFAULT
  }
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

  const xOnlyPubkey = compressedPubkey.subarray(COMPRESSED_PUBKEY_PREFIX_LENGTH)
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

export function estimateSweepVbytes(
  utxos: readonly Pick<SweepUtxo, 'scriptType'>[],
  destinationAddress: string,
  network: Network
): number {
  const inputsVbytes = utxos.reduce(
    (sum, utxo) => sum + INPUT_VBYTES[utxo.scriptType],
    0
  )
  const outputVbytes = estimateOutputVbytes(destinationAddress, network)
  return Math.ceil(TX_BASE_VBYTES + inputsVbytes + outputVbytes)
}

export function computeSweepEstimate({
  utxos,
  destinationAddress,
  feeRateSatPerVb,
  network
}: {
  utxos: readonly Pick<SweepUtxo, 'scriptType' | 'value'>[]
  destinationAddress: string
  feeRateSatPerVb: number
  network: Network
}): SweepEstimate {
  if (utxos.length === 0) {
    return { ok: false, reason: 'empty', totalSats: 0 }
  }
  const totalSats = utxos.reduce((sum, utxo) => sum + utxo.value, 0)
  const vbytes = estimateSweepVbytes(utxos, destinationAddress, network)
  const feeSats = Math.ceil(vbytes * feeRateSatPerVb)
  const receiveSats = totalSats - feeSats
  if (receiveSats < DUST_LIMIT) {
    return { ok: false, reason: 'belowDust', totalSats }
  }
  return { feeSats, ok: true, receiveSats, totalSats, vbytes }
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
    compressedPubkey[0] === SECP256K1_PUBKEY_Y_EVEN
      ? privateKey
      : ecc.privateNegate(privateKey)
  const xOnlyPubkey = compressedPubkey.subarray(COMPRESSED_PUBKEY_PREFIX_LENGTH)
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

export function buildSignedSweepTransaction({
  utxos,
  privateKeyHex,
  compressed,
  destinationAddress,
  feeRateSatPerVb,
  network
}: {
  utxos: readonly SweepUtxo[]
  privateKeyHex: string
  compressed: boolean
  destinationAddress: string
  feeRateSatPerVb: number
  network: Network
}): { txHex: string; txid: string; feeSats: number; receiveSats: number } {
  const estimate = computeSweepEstimate({
    destinationAddress,
    feeRateSatPerVb,
    network,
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
    ? Buffer.from(compressedPubkey.subarray(COMPRESSED_PUBKEY_PREFIX_LENGTH))
    : undefined

  for (const utxo of utxos) {
    if (utxo.scriptType === 'P2PKH') {
      if (!utxo.rawTxHex) {
        throw new Error('Missing previous transaction hex for P2PKH input')
      }
      psbt.addInput({
        hash: utxo.txid,
        index: utxo.vout,
        nonWitnessUtxo: Buffer.from(utxo.rawTxHex, 'hex')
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
