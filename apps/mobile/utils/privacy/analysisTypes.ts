// ── Transaction ──────────────────────────────────────────────────────────────

export type AnalysisTx = {
  txid: string
  version: number
  locktime: number
  size: number
  weight: number
  fee: number
  vin: AnalysisInput[]
  vout: AnalysisOutput[]
  status: TxStatus
}

export type AnalysisInput = {
  txid: string
  vout: number
  prevout: {
    scriptpubkey: string
    scriptpubkey_asm: string
    scriptpubkey_type: string
    scriptpubkey_address: string
    value: number
  } | null
  scriptsig: string
  scriptsig_asm: string
  witness?: string[]
  is_coinbase: boolean
  sequence: number
  /** ASM of the P2SH redeem script (present when spending P2SH) */
  inner_redeemscript_asm?: string
  /** ASM of the P2WSH witness script (present when spending P2WSH/P2SH-P2WSH) */
  inner_witnessscript_asm?: string
}

export type AnalysisOutput = {
  scriptpubkey: string
  scriptpubkey_asm: string
  scriptpubkey_type: string
  scriptpubkey_address?: string
  value: number
}

type TxStatus = {
  confirmed: boolean
  block_height?: number
  block_hash?: string
  block_time?: number
}

// ── Outspend ────────────────────────────────────────────────────────────────

export type AnalysisOutspend = {
  spent: boolean
  txid?: string
  vin?: number
  status?: TxStatus
}

// ── Address ─────────────────────────────────────────────────────────────────

export type AnalysisAddress = {
  address: string
  chain_stats: {
    funded_txo_count: number
    funded_txo_sum: number
    spent_txo_count: number
    spent_txo_sum: number
    tx_count: number
  }
  mempool_stats: {
    funded_txo_count: number
    funded_txo_sum: number
    spent_txo_count: number
    spent_txo_sum: number
    tx_count: number
  }
}

// ── UTXOs ────────────────────────────────────────────────────────────────────

export type AnalysisUtxo = {
  txid: string
  vout: number
  value: number
  status: TxStatus
}
