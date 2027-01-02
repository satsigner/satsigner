import type { Finding } from '../types'
import { getSpendableOutputs } from './tx-utils'
import type { TxHeuristic } from './types'

/**
 * Coin Selection Pattern Detection
 *
 * Detect FIFO, LIFO, and BnB (Branch and Bound) patterns:
 * - BnB: changeless transactions (Bitcoin Core uses BnB to find exact-match input sets)
 * - FIFO: inputs ordered oldest-first by confirmation height
 * - LIFO: inputs ordered newest-first by confirmation height
 *
 * These patterns fingerprint specific wallet software.
 */
export const analyzeCoinSelection: TxHeuristic = (tx) => {
  const findings: Finding[] = []

  // Need at least 1 input and filter out coinbase
  const nonCoinbase = tx.vin.filter((v) => !v.is_coinbase)
  if (nonCoinbase.length === 0) {
    return { findings }
  }

  // Check for BnB (Branch and Bound) pattern: changeless transaction
  // BnB tries to find an exact-match input set that avoids creating change
  // Only a payment can be "changeless": 3+ inputs to 1 output is classified as
  // a consolidation (consolidation-fan-in), and an output back to an input
  // address is a self-send (h2-self-send). Neither has a change output to
  // avoid, so neither earns the credit. Sweeps (1-in-1-out) never qualify.
  const spendable = getSpendableOutputs(tx.vout)
  const inputAddresses = new Set(
    nonCoinbase.map((v) => v.prevout?.scriptpubkey_address)
  )
  const [only] = spendable
  if (
    spendable.length === 1 &&
    nonCoinbase.length === 2 &&
    !(
      only?.scriptpubkey_address &&
      inputAddresses.has(only.scriptpubkey_address)
    )
  ) {
    // Two inputs, single output to a new address (no change) = possible BnB
    findings.push({
      confidence: 'medium',
      description:
        'This transaction has multiple inputs but no change output. This is consistent ' +
        'with Branch-and-Bound (BnB) coin selection, which finds input combinations that ' +
        'exactly match the payment amount plus fee. BnB is used by Bitcoin Core and ' +
        'Sparrow. Changeless transactions are better for privacy since there is no ' +
        'change output to link back to the sender.',
      id: 'h-coin-selection-bnb',
      params: { inputCount: nonCoinbase.length },
      recommendation:
        'Changeless transactions are good for privacy. Continue using wallets with ' +
        'BnB coin selection when possible.',
      scoreImpact: 3,
      severity: 'good',
      title: 'Changeless transaction (possible Branch-and-Bound selection)'
    })
  }

  // For FIFO/LIFO detection, we need input confirmation heights
  // We can only check this if inputs have prevout data (not raw tx analysis)
  // Use sequence numbers and prevout data as proxy
  if (nonCoinbase.length >= 3) {
    // We don't have direct confirmation heights for inputs, but we can
    // check input values for patterns that suggest algorithmic selection
    const values = nonCoinbase
      .map((v) => v.prevout?.value ?? 0)
      .filter((v) => v > 0)

    if (values.length >= 3) {
      // Check if inputs are sorted by value (ascending or descending)
      const ascending = values.every((v, i) => {
        const prev = values[i - 1]
        return prev === undefined || v >= prev
      })
      const descending = values.every((v, i) => {
        const prev = values[i - 1]
        return prev === undefined || v <= prev
      })

      if (ascending && !descending) {
        findings.push({
          confidence: 'low',
          description:
            'Inputs are sorted from smallest to largest value. This ordering pattern ' +
            'may indicate specific coin selection behavior (smallest-first). Some wallets ' +
            'use this approach to minimize the number of inputs needed.',
          id: 'h-coin-selection-value-asc',
          params: { inputCount: values.length },
          recommendation:
            'Input ordering can fingerprint wallet software. Consider using wallets with ' +
            'randomized input ordering for better privacy.',
          scoreImpact: -1,
          severity: 'low',
          title: 'Inputs ordered by ascending value'
        })
      } else if (descending && !ascending) {
        findings.push({
          confidence: 'low',
          description:
            'Inputs are sorted from largest to smallest value. This ordering pattern ' +
            'may indicate largest-first coin selection, which is used by some wallet ' +
            'implementations to minimize the total number of inputs.',
          id: 'h-coin-selection-value-desc',
          params: { inputCount: values.length },
          recommendation:
            'Input ordering can fingerprint wallet software. Consider using wallets with ' +
            'randomized input ordering for better privacy.',
          scoreImpact: -1,
          severity: 'low',
          title: 'Inputs ordered by descending value'
        })
      }
    }
  }

  return { findings }
}
