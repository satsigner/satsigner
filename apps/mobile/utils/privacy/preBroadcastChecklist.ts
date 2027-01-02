/**
 * Pre-broadcast checklist for a transaction that is not on chain yet: what it
 * reveals to observers, and what is worth checking before signing.
 *
 * Copied from am-i-exposed (MIT) — see LICENSE.am-i-exposed.
 */
import type { AnalysisTx } from './analysisTypes'
import type { RecommendedFees } from './fees'
import type { Finding, ScoringResult } from './types'

export type DraftStatus = 'unsigned' | 'partial' | 'signed'

export type SafetyId =
  | 'fee-absurd'
  | 'fee-high'
  | 'fee-low'
  | 'dust'
  | 'rbf-on'
  | 'rbf-off'
  | 'locktime-none'
  | 'reused-output'
  | 'unsigned'
  | 'partial'
  | 'signatures-later'

export type SafetyTone = 'bad' | 'warn' | 'info' | 'good'

export type SafetyItem = {
  id: SafetyId
  tone: SafetyTone
  params?: Record<string, string | number>
}

export type Checklist = {
  reveals: Finding[]
  safety: SafetyItem[]
  feeRate: number | null
}

export const ABSURD_FEE_RATE = 1000
export const ABSURD_FEE_SHARE = 0.1
export const DUST_LIMIT = 546
const MAX_REVEALS = 5
const SEVERITY_RANK: Record<string, number> = {
  critical: 0,
  high: 1,
  low: 3,
  medium: 2
}

export function buildChecklist({
  status,
  tx,
  result,
  fees,
  outputTxCounts
}: {
  status: DraftStatus
  tx: AnalysisTx
  result: ScoringResult
  fees: RecommendedFees | null
  outputTxCounts: Map<string, number> | null
}): Checklist {
  const reveals = result.findings
    .filter(
      (finding) => finding.scoreImpact < 0 && finding.severity in SEVERITY_RANK
    )
    .toSorted(
      (a, b) =>
        (SEVERITY_RANK[a.severity] ?? 4) - (SEVERITY_RANK[b.severity] ?? 4) ||
        a.scoreImpact - b.scoreImpact
    )
    .slice(0, MAX_REVEALS)

  const safety = buildSafetyItems({ fees, outputTxCounts, status, tx })

  return { feeRate: feeRateOf(tx), reveals, safety }
}

function buildSafetyItems({
  status,
  tx,
  fees,
  outputTxCounts
}: {
  status: DraftStatus
  tx: AnalysisTx
  fees: RecommendedFees | null
  outputTxCounts: Map<string, number> | null
}): SafetyItem[] {
  const items: SafetyItem[] = []

  if (status === 'unsigned') {
    items.push({ id: 'unsigned', tone: 'info' })
  }
  if (status === 'partial') {
    items.push({ id: 'partial', tone: 'info' })
  }
  if (status !== 'signed') {
    items.push({ id: 'signatures-later', tone: 'info' })
  }

  const feeItem = feeSafetyItem(tx, fees)
  if (feeItem) {
    items.push(feeItem)
  }

  const dust = tx.vout.filter(
    (output) =>
      output.scriptpubkey_type !== 'op_return' && output.value < DUST_LIMIT
  ).length
  if (dust > 0) {
    items.push({ id: 'dust', params: { count: dust }, tone: 'warn' })
  }

  const rbf = tx.vin.some((input) => input.sequence < 0xff_ff_ff_fe)
  items.push({ id: rbf ? 'rbf-on' : 'rbf-off', tone: 'info' })
  if (tx.locktime === 0) {
    items.push({ id: 'locktime-none', tone: 'info' })
  }

  if (outputTxCounts) {
    const reused = tx.vout.filter(
      (output) =>
        output.scriptpubkey_address !== undefined &&
        (outputTxCounts.get(output.scriptpubkey_address) ?? 0) > 0
    ).length
    if (reused > 0) {
      items.push({
        id: 'reused-output',
        params: { count: reused },
        tone: 'bad'
      })
    }
  }

  return items
}

function feeRateOf(tx: AnalysisTx): number | null {
  const known = tx.vin.every((input) => input.prevout !== null)
  const vsize = Math.ceil(tx.weight / 4)
  return known && vsize > 0 ? tx.fee / vsize : null
}

function feeSafetyItem(
  tx: AnalysisTx,
  fees: RecommendedFees | null
): SafetyItem | null {
  const feeRate = feeRateOf(tx)
  if (feeRate === null) {
    return null
  }

  const outputTotal = tx.vout.reduce((sum, output) => sum + output.value, 0)
  if (feeRate > ABSURD_FEE_RATE || tx.fee > outputTotal * ABSURD_FEE_SHARE) {
    return {
      id: 'fee-absurd',
      params: { fee: tx.fee, rate: Math.round(feeRate) },
      tone: 'bad'
    }
  }
  if (!fees) {
    return null
  }
  if (feeRate > fees.fastestFee * 2) {
    return {
      id: 'fee-high',
      params: { fastest: fees.fastestFee, rate: Math.round(feeRate) },
      tone: 'warn'
    }
  }
  if (feeRate < fees.economyFee) {
    return {
      id: 'fee-low',
      params: {
        economy: fees.economyFee,
        rate: Math.round(feeRate * 10) / 10
      },
      tone: 'warn'
    }
  }
  return null
}
