import type { Account } from '@/types/models/Account'
import type { ScriptVersionType } from '@/types/models/Script'
import type { Network, Server } from '@/types/settings/blockchain'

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

export type SweepKeyScan = {
  privateKeyHex: string
  compressed: boolean
  serverUrl: string
  utxos: SweepUtxo[]
  error: string
}

export type SweepEstimateRejection = 'empty' | 'belowDust'

export type SweepEstimate =
  | {
      ok: true
      totalSats: number
      feeSats: number
      receiveSats: number
      vbytes: number
    }
  | { ok: false; reason: SweepEstimateRejection; totalSats: number }

export type SignedSweepTransaction = {
  txHex: string
  txid: string
  feeSats: number
  receiveSats: number
}

export type WifSweepRequest = {
  utxos: readonly SweepUtxo[]
  privateKeyHex: string
  compressed: boolean
  destinationAccount: Account
  feeRateSatPerVb: number
  network: Network
  server: Server
}

export type WifSweepResult = {
  txid: string
  feeSats: number
  receiveSats: number
  destinationAddress: string
}
