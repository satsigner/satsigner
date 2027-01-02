/**
 * Entry points of the on-device privacy engine: transaction analysis and
 * address analysis. Pure TypeScript, no React, no network.
 *
 * Copied from am-i-exposed (MIT) — see LICENSE.am-i-exposed.
 */
import type { AnalysisAddress, AnalysisTx, AnalysisUtxo } from './analysisTypes'
import { enrichFindingsWithMetadata } from './findingMetadata'
import { ADDRESS_HEURISTICS } from './heuristicRegistry'
import type { TxContext } from './heuristics/types'
import { calculateScore } from './scoring/score'
import { finalizeTxResult, runTxHeuristics } from './txPipeline'
import type { Finding, ScoringResult } from './types'

/**
 * Run every transaction heuristic and return the scored result.
 *
 * A failing heuristic is skipped, so a malformed or incomplete transaction can
 * never break the analysis.
 */
export function analyzeTransaction(
  tx: AnalysisTx,
  rawHex?: string,
  ctx?: TxContext
): ScoringResult {
  return finalizeTxResult(runTxHeuristics(tx, rawHex, ctx))
}

/** Run every address heuristic and return the scored result. */
export function analyzeAddress(
  address: AnalysisAddress,
  utxos: AnalysisUtxo[],
  txs: AnalysisTx[]
): ScoringResult {
  const findings: Finding[] = []

  for (const heuristic of ADDRESS_HEURISTICS) {
    try {
      findings.push(...heuristic.fn(address, utxos, txs).findings)
    } catch {
      // A throwing heuristic must not break the whole analysis.
    }
  }

  enrichFindingsWithMetadata(findings)
  return calculateScore(findings, 'address')
}
