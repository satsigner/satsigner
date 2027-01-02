/**
 * Pre-broadcast privacy check for an unsent draft: the transaction's privacy
 * score plus the checklist of what it reveals and what is worth checking
 * before signing. Advisory only — it never blocks sending.
 */
import type { Output } from '@/types/models/Output'
import type { Utxo } from '@/types/models/Utxo'

import { toAnalysisDraftTx } from './adapters/draftTxAdapter'
import { analyzeTransaction } from './analyzeTransaction'
import type { RecommendedFees } from './fees'
import type { DraftStatus, Checklist } from './preBroadcastChecklist'
import { buildChecklist } from './preBroadcastChecklist'
import type { ScoringResult } from './types'

export type DraftPrivacyInput = {
  inputs: Map<string, Utxo>
  outputs: Output[]
  fee: number
  timeLock: number
  rbf: boolean
  vsize: number
  status: DraftStatus
  fees: RecommendedFees | null
  outputTxCounts: Map<string, number> | null
}

export type DraftPrivacyCheck = {
  result: ScoringResult
  checklist: Checklist
}

export function checkDraftPrivacy({
  inputs,
  outputs,
  fee,
  timeLock,
  rbf,
  vsize,
  status,
  fees,
  outputTxCounts
}: DraftPrivacyInput): DraftPrivacyCheck {
  const tx = toAnalysisDraftTx({
    fee,
    inputs,
    outputs,
    rbf,
    timeLock,
    vsize
  })
  const result = analyzeTransaction(tx)

  return {
    checklist: buildChecklist({ fees, outputTxCounts, result, status, tx }),
    result
  }
}
