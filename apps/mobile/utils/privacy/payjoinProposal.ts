/**
 * Pre-signature privacy review of a Payjoin proposal: the proposal is not on
 * chain yet, so the findings are what signing it would reveal. Advisory only —
 * the user decides, and declining falls back to signing the original.
 */
import type { Network } from '@/types/settings/blockchain'

import { toAnalysisPsbtTx } from './adapters/psbtTxAdapter'
import { analyzeTransaction } from './analyzeTransaction'
import type { ScoringResult } from './types'

export function checkPayjoinProposalPrivacy({
  network,
  psbtBase64
}: {
  network?: Network
  psbtBase64: string
}): ScoringResult | null {
  const tx = toAnalysisPsbtTx(psbtBase64, network)
  if (!tx) {
    return null
  }
  return analyzeTransaction(tx)
}
