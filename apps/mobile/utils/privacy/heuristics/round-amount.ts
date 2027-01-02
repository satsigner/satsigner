import { SATS_PER_BTC } from '../constants'
import type { Finding } from '../types'
import { isCoinbase, getValuedOutputs } from './tx-utils'
import type { TxHeuristic } from './types'

// Round fiat values people commonly send (same denominations for USD and EUR)
const ROUND_FIAT_VALUES = [
  5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 25_000, 50_000,
  100_000
]

// Round sat multiples (10k+ only; 1000 sats is too common to be a meaningful signal).
// Round BTC denominations (0.001 BTC and up) are all multiples of 10k sats.
const ROUND_SAT_MULTIPLES = [10_000, 100_000, 1_000_000, 10_000_000]

/**
 * H1: Round Amount Detection
 *
 * Round payment amounts reveal information because change outputs are
 * rarely round. When one output is a round number and the other is not,
 * the round output is almost certainly the payment.
 *
 * Impact: -8 to -20
 */
export const analyzeRoundAmounts: TxHeuristic = (tx, _rawHex?, ctx?) => {
  const findings: Finding[] = []
  // Filter to spendable outputs (exclude OP_RETURN and other non-spendable)
  const outputs = getValuedOutputs(tx.vout)

  // Skip coinbase transactions (block reward amounts are protocol-defined)
  if (isCoinbase(tx)) {
    return { findings }
  }

  // Skip single-output transactions (no change to distinguish)
  if (outputs.length < 2) {
    return { findings }
  }

  const btcRound = outputs.map((out) => isRoundAmount(out.value))
  const roundOutputCount = btcRound.filter(Boolean).length

  if (roundOutputCount > 0 && roundOutputCount < outputs.length) {
    // Some (but not all) outputs are round - strong change indicator
    const impact = Math.min(roundOutputCount * 8, 20)
    findings.push({
      confidence: 'high',
      description:
        `${roundOutputCount} of ${outputs.length} outputs are round numbers. ` +
        `Round payment amounts make it trivial to distinguish payments from change, ` +
        `revealing the exact amount sent and which output is change.`,
      id: 'h1-round-amount',
      params: { count: roundOutputCount, total: outputs.length },
      recommendation:
        'Avoid sending round BTC amounts. Many wallets let you send exact sat amounts. Even adding a few random sats helps obscure the payment amount.',
      scoreImpact: -impact,
      severity: impact >= 10 ? 'medium' : 'low',
      title: `${roundOutputCount} round amount output${roundOutputCount > 1 ? 's' : ''} detected`
    })
  } else if (roundOutputCount > 0 && roundOutputCount === outputs.length) {
    // All outputs are round - still leaks information (payment amount is
    // identifiable as one of the round values), but lower confidence since
    // CoinJoin or batch payments can also produce all-round outputs.
    findings.push({
      confidence: 'medium',
      description:
        `All ${outputs.length} outputs are round numbers. While this prevents using ` +
        `round amounts alone to distinguish payment from change, the payment amount is ` +
        `still identifiable as one of the round values.`,
      id: 'h1-round-amount',
      params: { count: roundOutputCount, total: outputs.length },
      recommendation:
        'Avoid sending round BTC amounts. Even adding a few random sats helps obscure which output is the payment.',
      scoreImpact: -3,
      severity: 'low',
      title: 'All outputs are round amounts'
    })
  }

  // Round fiat amount detection (USD + EUR, requires historical price)
  const tol = ctx?.isCustomApi
    ? ROUND_USD_TOLERANCE_SELF_HOSTED
    : ROUND_USD_TOLERANCE_DEFAULT

  // Collect per-output fiat matches (deduplicate: each output counts once even if both USD and EUR match).
  // BTC-round outputs are already counted above, so they are not matched again in fiat.
  const fiatMatchedIndices = new Set<number>()

  // USD detection
  const roundUsdOutputs: { index: number; usd: number }[] = []
  if (ctx?.usdPrice) {
    for (const [i, out] of outputs.entries()) {
      if (btcRound[i]) {
        continue
      }
      const usdMatch = getMatchingRoundFiat(out.value, ctx.usdPrice, tol)
      if (usdMatch !== null) {
        roundUsdOutputs.push({ index: i, usd: usdMatch })
        fiatMatchedIndices.add(i)
      }
    }
  }

  // EUR detection
  const roundEurOutputs: { index: number; eur: number }[] = []
  if (ctx?.eurPrice) {
    for (const [i, out] of outputs.entries()) {
      if (btcRound[i]) {
        continue
      }
      const eurMatch = getMatchingRoundFiat(out.value, ctx.eurPrice, tol)
      if (eurMatch !== null) {
        roundEurOutputs.push({ eur: eurMatch, index: i })
        fiatMatchedIndices.add(i)
      }
    }
  }

  // Fiat findings only fire if some output is neither BTC-round nor fiat-round (USD or EUR)
  const fiatDistinguishes =
    roundOutputCount + fiatMatchedIndices.size < outputs.length

  // Emit USD finding
  if (ctx?.usdPrice && roundUsdOutputs.length > 0 && fiatDistinguishes) {
    const impact = Math.min(roundUsdOutputs.length * 8, 20)
    const usdValues = roundUsdOutputs
      .map((o) => `$${o.usd.toLocaleString('en-US')}`)
      .join(', ')
    findings.push({
      confidence: 'high',
      description:
        `${roundUsdOutputs.length} of ${outputs.length} outputs correspond to round USD amounts (${usdValues}) ` +
        `at the BTC price when this transaction was confirmed (~$${Math.round(ctx.usdPrice).toLocaleString('en-US')}/BTC). ` +
        `People commonly send round fiat amounts, making these outputs likely payments and the rest change.`,
      id: 'h1-round-usd-amount',
      params: {
        count: roundUsdOutputs.length,
        total: outputs.length,
        usdPrice: Math.round(ctx.usdPrice),
        usdValues
      },
      recommendation:
        'Avoid sending exact dollar amounts. When buying BTC, withdraw the full amount rather than a round fiat value. ' +
        'Add a random offset to the payment amount to obscure fiat-denominated rounding.',
      scoreImpact: -impact,
      severity: impact >= 10 ? 'medium' : 'low',
      title: `${roundUsdOutputs.length} round USD amount output${roundUsdOutputs.length > 1 ? 's' : ''} detected`
    })
  }

  // Emit EUR finding for outputs that matched EUR but NOT USD (avoid double-counting)
  if (ctx?.eurPrice) {
    const eurOnlyOutputs = roundEurOutputs.filter(
      (o) => !roundUsdOutputs.some((u) => u.index === o.index)
    )
    if (eurOnlyOutputs.length > 0 && fiatDistinguishes) {
      const impact = Math.min(eurOnlyOutputs.length * 8, 20)
      const eurValues = eurOnlyOutputs
        .map((o) => `EUR${o.eur.toLocaleString('en-US')}`)
        .join(', ')
      findings.push({
        confidence: 'high',
        description:
          `${eurOnlyOutputs.length} of ${outputs.length} outputs correspond to round EUR amounts (${eurValues}) ` +
          `at the BTC price when this transaction was confirmed (~EUR${Math.round(ctx.eurPrice).toLocaleString('en-US')}/BTC). ` +
          `People commonly send round fiat amounts, making these outputs likely payments and the rest change.`,
        id: 'h1-round-eur-amount',
        params: {
          count: eurOnlyOutputs.length,
          eurPrice: Math.round(ctx.eurPrice),
          eurValues,
          total: outputs.length
        },
        recommendation:
          'Avoid sending exact euro amounts. When buying BTC, withdraw the full amount rather than a round fiat value. ' +
          'Add a random offset to the payment amount to obscure fiat-denominated rounding.',
        scoreImpact: -impact,
        severity: impact >= 10 ? 'medium' : 'low',
        title: `${eurOnlyOutputs.length} round EUR amount output${eurOnlyOutputs.length > 1 ? 's' : ''} detected`
      })
    }
  }

  return { findings }
}

export function isRoundAmount(sats: number): boolean {
  for (const multiple of ROUND_SAT_MULTIPLES) {
    if (sats >= multiple && sats % multiple === 0) {
      return true
    }
  }

  return false
}

/** Default tolerance for public mempool.space (high-quality price data). */
export const ROUND_USD_TOLERANCE_DEFAULT = 0.005 // 0.5%
/** Looser tolerance for self-hosted mempool instances whose historical price may differ slightly. */
export const ROUND_USD_TOLERANCE_SELF_HOSTED = 0.01 // 1%

/**
 * Check if a satoshi value corresponds to a round fiat amount at the given price.
 * Returns the matching round fiat value, or null if no match.
 *
 * @param tolerancePct - fractional tolerance (0.005 = 0.5%, 0.01 = 1%).
 *   Use the tighter default for public mempool.space and the looser value
 *   for self-hosted instances where historical prices may vary.
 */
export function getMatchingRoundFiat(
  sats: number,
  fiatPerBtc: number,
  tolerancePct: number = ROUND_USD_TOLERANCE_DEFAULT
): number | null {
  const fiatValue = (sats / SATS_PER_BTC) * fiatPerBtc
  for (const roundFiat of ROUND_FIAT_VALUES) {
    const tolerance = roundFiat * tolerancePct
    if (Math.abs(fiatValue - roundFiat) <= tolerance) {
      return roundFiat
    }
  }
  return null
}
