import { DUST_THRESHOLD } from '../constants'
import type { Finding } from '../types'
import type { AddressHeuristic } from './types'

/**
 * H9: UTXO Set Analysis + H12: Dust Detection
 *
 * Analyzes the UTXO set for privacy-relevant patterns:
 * - Large UTXO counts increase exposure when spent together (CIOH)
 * - Dust UTXOs (<1000 sats) may be surveillance dust attacks
 *
 * Impact: -3 to -10
 */
export const analyzeUtxos: AddressHeuristic = (_address, utxos) => {
  const findings: Finding[] = []

  if (utxos.length === 0) {
    return { findings }
  }

  // --- Dust detection ---
  const dustUtxos = utxos.filter((u) => u.value < DUST_THRESHOLD)

  if (dustUtxos.length > 0) {
    const totalDust = dustUtxos.reduce((sum, u) => sum + u.value, 0)
    findings.push({
      confidence: 'high',
      description:
        `Found ${dustUtxos.length} UTXO${dustUtxos.length > 1 ? 's' : ''} below ${DUST_THRESHOLD} sats (total: ${totalDust} sats). ` +
        `Tiny unsolicited UTXOs are often "dusting attacks" - surveillance entities send small amounts to track your spending. ` +
        `When you spend dust alongside other UTXOs, it links those UTXOs together via the common-input-ownership heuristic.`,
      id: 'h9-dust-detected',
      params: {
        count: dustUtxos.length,
        dustCount: dustUtxos.length,
        threshold: DUST_THRESHOLD,
        totalDust
      },
      recommendation:
        "Do NOT spend these dust UTXOs. Freeze them in your wallet's coin control feature. If your wallet does not support coin control, consider switching to one that does (Sparrow, Bitcoin Core).",
      scoreImpact: dustUtxos.length >= 3 ? -8 : -5,
      severity: dustUtxos.length >= 3 ? 'high' : 'medium',
      title: `${dustUtxos.length} potential dust UTXO${dustUtxos.length > 1 ? 's' : ''} detected`
    })
  }

  // --- UTXO count analysis ---
  if (utxos.length >= 20) {
    findings.push({
      confidence: 'deterministic',
      description: `This address holds ${utxos.length} UTXOs. Spending multiple UTXOs in a single transaction links them together via CIOH, reducing privacy. Large UTXO sets also increase transaction fees.`,
      id: 'h9-many-utxos',
      params: { utxoCount: utxos.length },
      recommendation:
        'Use coin control to select specific UTXOs when spending. When possible, spend exact amounts to avoid change. ' +
        'Consider consolidating during low-fee periods. For stronger privacy, run UTXOs through a CoinJoin before consolidation - but note that some exchanges may flag CoinJoin deposits.',
      scoreImpact: -3,
      severity: 'medium',
      title: `Large UTXO set (${utxos.length} UTXOs)`
    })
  } else if (utxos.length >= 5) {
    findings.push({
      confidence: 'deterministic',
      description: `This address has ${utxos.length} UTXOs. Be mindful when spending - combining UTXOs in a single transaction reveals common ownership.`,
      id: 'h9-moderate-utxos',
      params: { utxoCount: utxos.length },
      recommendation:
        'Use coin control to select specific UTXOs when sending. Avoid auto-selection that combines all UTXOs.',
      scoreImpact: -2,
      severity: 'low',
      title: `${utxos.length} UTXOs on this address`
    })
  }

  if (findings.length === 0) {
    findings.push({
      confidence: 'deterministic',
      description:
        'No dust UTXOs detected and the UTXO count is manageable. This is a healthy state for privacy.',
      id: 'h9-clean',
      recommendation: 'Continue practicing good UTXO management.',
      scoreImpact: 2,
      severity: 'good',
      title: 'Clean UTXO set'
    })
  }

  return { findings }
}
