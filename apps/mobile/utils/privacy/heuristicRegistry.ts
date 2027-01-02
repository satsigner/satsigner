/**
 * Ordered registry of the ported heuristics.
 *
 * Copied from am-i-exposed (MIT) — see LICENSE.am-i-exposed. The upstream
 * "entity" heuristic is left out: it needs the optional offline entity filter
 * pack, which Satsigner does not ship.
 */
import {
  analyzeAddressReuse,
  analyzeAddressType,
  analyzeAnonymitySet,
  analyzeBip47Notification,
  analyzeBip69,
  analyzeChangeDetection,
  analyzeCioh,
  analyzeCoinbase,
  analyzeCoinJoin,
  analyzeCoinJoinPremix,
  analyzeCoinSelection,
  analyzeConsolidation,
  analyzeDustOutputs,
  analyzeDustSpending,
  analyzeEntropy,
  analyzeExchangePattern,
  analyzeFees,
  analyzeHighActivityAddress,
  analyzeMultisigDetection,
  analyzeOpReturn,
  analyzePeelChain,
  analyzePostMix,
  analyzeRecurringPayment,
  analyzeRicochet,
  analyzeRoundAmounts,
  analyzeScriptTypeMix,
  analyzeSpendingPattern,
  analyzeTiming,
  analyzeUnnecessaryInput,
  analyzeUtxoAgeSpread,
  analyzeUtxos,
  analyzeWalletFingerprint,
  analyzeWitnessData
} from './heuristics'
import type { AddressHeuristic, TxHeuristic } from './heuristics/types'
import { ADDRESS_HEURISTIC_META, TX_HEURISTIC_META } from './heuristicSteps'

type TxHeuristicId = (typeof TX_HEURISTIC_META)[number]['id']

const TX_FNS: Record<TxHeuristicId, TxHeuristic> = {
  anon: analyzeAnonymitySet,
  bip47: analyzeBip47Notification,
  bip69: analyzeBip69,
  coinbase: analyzeCoinbase,
  coinsel: analyzeCoinSelection,
  consolidation: analyzeConsolidation,
  dust: analyzeDustOutputs,
  'dust-spend': analyzeDustSpending,
  exchange: analyzeExchangePattern,
  h1: analyzeRoundAmounts,
  h11: analyzeWalletFingerprint,
  h17: analyzeMultisigDetection,
  h2: analyzeChangeDetection,
  h3: analyzeCioh,
  h4: analyzeCoinJoin,
  h5: analyzeEntropy,
  h6: analyzeFees,
  h7: analyzeOpReturn,
  peel: analyzePeelChain,
  postmix: analyzePostMix,
  ricochet: analyzeRicochet,
  script: analyzeScriptTypeMix,
  timing: analyzeTiming,
  tx0: analyzeCoinJoinPremix,
  unnecessary: analyzeUnnecessaryInput,
  'utxo-age': analyzeUtxoAgeSpread,
  witness: analyzeWitnessData
}

export const TX_HEURISTICS = TX_HEURISTIC_META.map((meta) => ({
  ...meta,
  fn: TX_FNS[meta.id]
}))

type AddressHeuristicId = (typeof ADDRESS_HEURISTIC_META)[number]['id']

const ADDRESS_FNS: Record<AddressHeuristicId, AddressHeuristic> = {
  h10: analyzeAddressType,
  h8: analyzeAddressReuse,
  h9: analyzeUtxos,
  highactivity: analyzeHighActivityAddress,
  recurring: analyzeRecurringPayment,
  spending: analyzeSpendingPattern
}

export const ADDRESS_HEURISTICS = ADDRESS_HEURISTIC_META.map((meta) => ({
  ...meta,
  fn: ADDRESS_FNS[meta.id]
}))
