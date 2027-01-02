import type { Finding } from '../types'
import { isCoinbase, isOpReturnOutput } from './tx-utils'
import type { TxHeuristic } from './types'

/**
 * Script Type Mix Analysis
 *
 * When a transaction mixes different script types (e.g., P2WPKH inputs
 * with a P2TR change output), it makes change detection easier because
 * the change output often matches the input type.
 *
 * Conversely, when all inputs and outputs use the same script type,
 * change detection is harder.
 *
 * Impact: -8 to +2
 */
export const analyzeScriptTypeMix: TxHeuristic = (tx) => {
  const findings: Finding[] = []

  // Skip coinbase transactions (no meaningful input scripts)
  if (isCoinbase(tx)) {
    return { findings }
  }

  // Check for bare multisig outputs (P2MS) - a serious privacy concern
  const multisigOutputs = tx.vout.filter(
    (out) => out.scriptpubkey_type === 'multisig'
  )
  if (multisigOutputs.length > 0) {
    findings.push({
      confidence: 'deterministic',
      description:
        `This transaction contains ${multisigOutputs.length} bare multisig (P2MS) output${multisigOutputs.length > 1 ? 's' : ''}. ` +
        'Bare multisig exposes ALL public keys directly on the blockchain, making it trivial to ' +
        'identify the signing parties. This is a legacy pattern that should be avoided.',
      id: 'script-multisig',
      params: { count: multisigOutputs.length },
      recommendation:
        'Use P2SH-wrapped or P2WSH-wrapped multisig instead of bare multisig. ' +
        'Better yet, use Taproot (P2TR) with MuSig2 or FROST for multisig that looks identical to single-sig on-chain.',
      scoreImpact: -8,
      severity: 'high',
      title: `Bare multisig output${multisigOutputs.length > 1 ? 's' : ''} detected`
    })
  }

  if (tx.vout.length < 2) {
    return { findings }
  }

  const inputTypes = new Set<string>()
  for (const vin of tx.vin) {
    if (vin.prevout?.scriptpubkey_type) {
      inputTypes.add(vin.prevout.scriptpubkey_type)
    }
  }

  const outputTypes = new Set<string>()
  for (const vout of tx.vout) {
    if (vout.scriptpubkey_type && !isOpReturnOutput(vout)) {
      outputTypes.add(vout.scriptpubkey_type)
    }
  }

  const allTypes = new Set([...inputTypes, ...outputTypes])

  // All same type = good for privacy
  if (allTypes.size === 1) {
    findings.push({
      confidence: 'deterministic',
      description:
        'All inputs and outputs use the same script type, making change detection harder. ' +
        'An observer cannot use script type mismatch to identify the change output.',
      id: 'script-uniform',
      recommendation:
        'Continue using wallets that maintain consistent address types.',
      scoreImpact: 2,
      severity: 'good',
      title: 'Uniform script types'
    })
    return { findings }
  }

  // Mixed types = fingerprinting signal
  const impact = allTypes.size >= 3 ? -3 : -1
  findings.push({
    confidence: 'deterministic',
    description:
      `This transaction uses ${allTypes.size} different script types (${[...allTypes].join(', ')}). ` +
      'Mixing script types makes change detection easier and can fingerprint the wallet software.',
    id: 'script-mixed',
    params: { typeCount: allTypes.size, types: [...allTypes].join(', ') },
    recommendation:
      'Use a wallet that keeps the same address format for all outputs. Consistent formats eliminate this signal.',
    scoreImpact: impact,
    severity: allTypes.size >= 3 ? 'medium' : 'low',
    title: `${allTypes.size} different script types in transaction`
  })

  return { findings }
}
