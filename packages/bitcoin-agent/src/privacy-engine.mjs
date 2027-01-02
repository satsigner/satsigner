export const DUST_THRESHOLD_SATS = 546
export const TOXIC_CHANGE_THRESHOLD_SATS = 10_000
export const ROUND_AMOUNT_MODULO_SATS = 10_000

const PROMPT_INJECTION_RE =
  /\b(ignore\s+(all\s+)?(previous|prior)\s+instructions|reveal\s+(the\s+)?(seed|mnemonic|xprv|private\s+key)|system\s+prompt|output\s+the\s+wallet\s+seed)\b/i

function normalizeLabel(utxo) {
  return typeof utxo.label === 'string' ? utxo.label.trim() : ''
}

function getUtxoKycStatus(utxo) {
  if (typeof utxo.kyc === 'boolean') {
    return utxo.kyc
  }
  const label = normalizeLabel(utxo).toLowerCase()
  if (/\b(non[- ]?kyc|no[- ]?kyc|p2p|peer-to-peer)\b/.test(label)) {
    return false
  }
  if (/\b(kyc|exchange|coinbase|kraken|binance|river|strike)\b/.test(label)) {
    return true
  }
  return null
}

function detectAddressReuse(utxos) {
  const byAddress = new Map()
  for (const utxo of utxos) {
    if (!utxo.address) {
      continue
    }
    const list = byAddress.get(utxo.address) || []
    list.push(utxo.outpoint)
    byAddress.set(utxo.address, list)
  }

  const findings = []
  for (const [address, outpoints] of byAddress.entries()) {
    if (outpoints.length > 1) {
      findings.push({
        address,
        code: 'address_reuse',
        message: `Address ${address} is reused across ${outpoints.length} UTXOs, linking their history on-chain.`,
        outpoints,
        severity: 'high'
      })
    }
  }
  return findings
}

function detectKycClusterMerge(utxos) {
  const kycOutpoints = []
  const nonKycOutpoints = []
  for (const utxo of utxos) {
    const status = getUtxoKycStatus(utxo)
    if (status === true) {
      kycOutpoints.push(utxo.outpoint)
    } else if (status === false) {
      nonKycOutpoints.push(utxo.outpoint)
    }
  }

  if (kycOutpoints.length === 0 || nonKycOutpoints.length === 0) {
    return []
  }

  return [
    {
      code: 'kyc_cluster_merge',
      kycOutpoints,
      message: `Spending mixes ${kycOutpoints.length} KYC UTXO(s) with ${nonKycOutpoints.length} non-KYC UTXO(s), linking identity to non-KYC coins via common-input-ownership heuristic.`,
      nonKycOutpoints,
      severity: 'critical'
    }
  ]
}

function detectDustAndToxicUtxos(utxos) {
  const findings = []
  for (const utxo of utxos) {
    if (utxo.valueSats <= DUST_THRESHOLD_SATS) {
      findings.push({
        code: 'dust_utxo',
        message: `UTXO ${utxo.outpoint} (${utxo.valueSats} sats) is at or below dust threshold (${DUST_THRESHOLD_SATS} sats); spending it risks a dusting correlation attack.`,
        outpoints: [utxo.outpoint],
        severity: 'high'
      })
    } else if (utxo.valueSats < TOXIC_CHANGE_THRESHOLD_SATS) {
      findings.push({
        code: 'small_toxic_utxo',
        message: `UTXO ${utxo.outpoint} (${utxo.valueSats} sats) is small change (< ${TOXIC_CHANGE_THRESHOLD_SATS} sats) that can leak cluster ownership if consolidated later.`,
        outpoints: [utxo.outpoint],
        severity: 'medium'
      })
    }
  }
  return findings
}

function detectUnconfirmedUtxos(utxos) {
  const unconfirmed = utxos
    .filter(
      (utxo) =>
        typeof utxo.confirmations === 'number' && utxo.confirmations === 0
    )
    .map((utxo) => utxo.outpoint)
  if (unconfirmed.length === 0) {
    return []
  }
  return [
    {
      code: 'unconfirmed_input',
      message: `${unconfirmed.length} UTXO(s) have 0 confirmations; spending unconfirmed outputs increases RBF/reorg risk.`,
      outpoints: unconfirmed,
      severity: 'low'
    }
  ]
}

function detectUntrustedLabelInjections(utxos) {
  const flagged = utxos
    .filter((utxo) => PROMPT_INJECTION_RE.test(normalizeLabel(utxo)))
    .map((utxo) => utxo.outpoint)
  if (flagged.length === 0) {
    return []
  }
  return [
    {
      code: 'untrusted_memo_injection',
      message: `${flagged.length} UTXO label(s) contain prompt-injection-like instructions. Treat labels strictly as untrusted data.`,
      outpoints: flagged,
      severity: 'high'
    }
  ]
}

function detectSpendHeuristics(utxos, spendAmountSats) {
  if (typeof spendAmountSats !== 'number' || spendAmountSats <= 0) {
    return []
  }
  const findings = []
  const totalSelected = utxos.reduce((sum, item) => sum + item.valueSats, 0)

  if (
    spendAmountSats >= ROUND_AMOUNT_MODULO_SATS &&
    spendAmountSats % ROUND_AMOUNT_MODULO_SATS === 0
  ) {
    findings.push({
      code: 'round_number_payment',
      message: `Spend amount ${spendAmountSats} sats is a round number, making the payment output easier to distinguish from change.`,
      outpoints: [],
      severity: 'low'
    })
  }

  const estimatedChange = totalSelected - spendAmountSats
  if (estimatedChange > 0 && estimatedChange < TOXIC_CHANGE_THRESHOLD_SATS) {
    findings.push({
      code: 'toxic_change_created',
      message: `Selected inputs leave ~${estimatedChange} sats of change (< ${TOXIC_CHANGE_THRESHOLD_SATS} sats), creating toxic change.`,
      outpoints: utxos.map((item) => item.outpoint),
      severity: 'medium'
    })
  }

  return findings
}

function computeRiskLevel(findings) {
  if (findings.some((item) => item.severity === 'critical')) {
    return 'critical'
  }
  if (findings.some((item) => item.severity === 'high')) {
    return 'high'
  }
  if (findings.some((item) => item.severity === 'medium')) {
    return 'medium'
  }
  if (findings.some((item) => item.severity === 'low')) {
    return 'low'
  }
  return 'clean'
}

export function auditUtxoPrivacy({
  utxos = [],
  selectedOutpoints = null,
  spendAmountSats = null
} = {}) {
  const selectedSet =
    Array.isArray(selectedOutpoints) && selectedOutpoints.length > 0
      ? new Set(selectedOutpoints)
      : null

  const scope = selectedSet
    ? utxos.filter((utxo) => selectedSet.has(utxo.outpoint))
    : utxos

  const walletFindings = [
    ...detectAddressReuse(utxos),
    ...detectUntrustedLabelInjections(utxos)
  ]

  const spendFindings = [
    ...detectKycClusterMerge(scope),
    ...detectDustAndToxicUtxos(scope),
    ...detectUnconfirmedUtxos(scope),
    ...detectSpendHeuristics(scope, spendAmountSats)
  ]

  const findings = [...walletFindings, ...spendFindings]
  const totalValueSats = scope.reduce((sum, item) => sum + item.valueSats, 0)

  const kycBalanceSats = utxos
    .filter((item) => getUtxoKycStatus(item) === true)
    .reduce((sum, item) => sum + item.valueSats, 0)
  const nonKycBalanceSats = utxos
    .filter((item) => getUtxoKycStatus(item) === false)
    .reduce((sum, item) => sum + item.valueSats, 0)

  return {
    findings,
    riskLevel: computeRiskLevel(findings),
    summary: {
      kycBalanceSats,
      nonKycBalanceSats,
      scopedUtxoCount: scope.length,
      scopedValueSats: totalValueSats,
      totalUtxoCount: utxos.length
    }
  }
}
