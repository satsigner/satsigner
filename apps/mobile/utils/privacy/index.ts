/**
 * On-device Bitcoin privacy heuristics: transaction and address scoring, and
 * the pre-broadcast checklist. Pure TypeScript, no network, no React.
 *
 * Ported from am-i-exposed (MIT) — see LICENSE.am-i-exposed.
 */
export { analyzeTransaction, analyzeAddress } from './analyzeTransaction'
export { checkDraftPrivacy } from './draftPrivacy'
export type { DraftPrivacyCheck, DraftPrivacyInput } from './draftPrivacy'
export { toAnalysisTx } from './adapters/accountTxAdapter'
export type { PrevoutSource } from './adapters/accountTxAdapter'
export { buildChecklist } from './preBroadcastChecklist'
export type {
  Checklist,
  DraftStatus,
  SafetyId,
  SafetyItem,
  SafetyTone
} from './preBroadcastChecklist'
export {
  calculateScore,
  getSummarySentiment,
  scoreToGrade
} from './scoring/score'
export type { SummarySentiment } from './scoring/score'
export { TX_HEURISTIC_META, ADDRESS_HEURISTIC_META } from './heuristicSteps'
export type { Finding, Grade, ScoringResult, Severity, TxType } from './types'
export type { RecommendedFees } from './fees'
