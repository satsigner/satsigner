import {
  DUST_THRESHOLD_SATS,
  ROUND_AMOUNT_MODULO_SATS,
  TOXIC_CHANGE_THRESHOLD_SATS
} from './privacy-engine.mjs'

export const CHAIN_ANALYSIS_DISCLAIMER =
  'This is an offline heuristic chain-analysis assessment based only on the supplied data. It is not a Chainalysis score, a sanctions determination, or proof of wrongdoing.'

const SANCTIONS_RE = /\b(sanction|sanctioned|ofac|sdn|blocked)\b/i
const MIXER_RE = /(mixer|coinjoin|wasabi|samourai|joinmarket)/i
const EXCHANGE_RE =
  /\b(exchange|kyc|binance|coinbase|kraken|strike|river|withdrawal)\b/i
const MINING_RE = /\b(mining|miner|pool|coinbase)\b/i
const P2P_RE = /\b(p2p|peer[- ]to[- ]peer)\b/i

const RISK_WEIGHTS = {
  address_reuse: 10,
  common_input_ownership: 8,
  consolidation_transaction: 10,
  dust_output: 5,
  equal_output_mixing: 12,
  mixer_label: 40,
  peel_chain_pattern: 5,
  possible_change_output: 2,
  round_number_output: 2,
  sanctions_label: 80,
  small_change_output: 2
}

const EXPOSURE_WEIGHTS = {
  exchange: 15,
  mixer: 45,
  sanctions: 90
}

const EXPOSURE_SEVERITIES = {
  exchange: 'low',
  mixer: 'high',
  sanctions: 'critical'
}

function categorizeText(text) {
  const value = String(text || '')
  if (!value.trim()) {
    return 'none'
  }
  if (SANCTIONS_RE.test(value)) {
    return 'sanctions'
  }
  if (MIXER_RE.test(value)) {
    return 'mixer'
  }
  if (EXCHANGE_RE.test(value)) {
    return 'exchange'
  }
  if (MINING_RE.test(value)) {
    return 'mining'
  }
  if (P2P_RE.test(value)) {
    return 'p2p'
  }
  return 'unknown'
}

function normalizeLabelEntry(entry) {
  if (typeof entry === 'string') {
    return { category: categorizeText(entry), entity: entry }
  }
  if (entry && typeof entry === 'object') {
    const entity =
      typeof entry.entity === 'string'
        ? entry.entity
        : typeof entry.label === 'string'
          ? entry.label
          : ''
    const category =
      typeof entry.category === 'string' &&
      ['exchange', 'mining', 'mixer', 'p2p', 'sanctions'].includes(
        entry.category
      )
        ? entry.category
        : categorizeText(entity)
    return { category, entity }
  }
  return { category: 'none', entity: '' }
}

function getLabelInfo(labels, address, fallbackLabel) {
  const fromFallback = normalizeLabelEntry(fallbackLabel)
  if (address && labels && address in labels) {
    const fromMap = normalizeLabelEntry(labels[address])
    if (fromMap.category !== 'none' && fromMap.category !== 'unknown') {
      return fromMap
    }
    if (
      fromFallback.category !== 'none' &&
      fromFallback.category !== 'unknown'
    ) {
      return fromFallback
    }
    return fromMap
  }
  return fromFallback
}

function createUnionFind() {
  const parent = new Map()
  function find(value) {
    if (!parent.has(value)) {
      parent.set(value, value)
      return value
    }
    let root = value
    while (parent.get(root) !== root) {
      root = parent.get(root)
    }
    let current = value
    while (parent.get(current) !== root) {
      const next = parent.get(current)
      parent.set(current, root)
      current = next
    }
    return root
  }
  function union(a, b) {
    const rootA = find(a)
    const rootB = find(b)
    if (rootA !== rootB) {
      parent.set(rootB, rootA)
    }
  }
  return { find, union }
}

function addFinding(findings, finding) {
  const duplicate = findings.some(
    (item) =>
      item.code === finding.code &&
      item.txid === finding.txid &&
      item.address === finding.address &&
      item.outpoint === finding.outpoint
  )
  if (!duplicate) {
    findings.push(finding)
  }
}

function shortOutpoint(outpoint) {
  return typeof outpoint === 'string' && outpoint.length > 18
    ? `${outpoint.slice(0, 10)}…${outpoint.slice(-4)}`
    : String(outpoint || '')
}

export function analyzeChainGraph({
  graph = null,
  maxHops = 4,
  target = null
} = {}) {
  const transactions = Array.isArray(graph)
    ? graph
    : Array.isArray(graph?.transactions)
      ? graph.transactions
      : []
  const labels = graph && !Array.isArray(graph) ? graph.labels || {} : {}

  const findings = []
  const txById = new Map()
  const outputByOutpoint = new Map()
  const addressAppearances = new Map()
  const unionFind = createUnionFind()

  for (const tx of transactions) {
    if (!tx || typeof tx.txid !== 'string') {
      continue
    }
    const inputs = Array.isArray(tx.inputs) ? tx.inputs : []
    const outputs = Array.isArray(tx.outputs) ? tx.outputs : []
    txById.set(tx.txid, { ...tx, inputs, outputs })

    for (const input of inputs) {
      if (!input?.address) {
        continue
      }
      const list = addressAppearances.get(input.address) || []
      list.push({ role: 'input', txid: tx.txid })
      addressAppearances.set(input.address, list)
    }

    outputs.forEach((output, vout) => {
      if (!output) {
        return
      }
      const outpoint = `${tx.txid}:${vout}`
      outputByOutpoint.set(outpoint, {
        ...output,
        outpoint,
        txid: tx.txid,
        vout
      })
      if (output.address) {
        const list = addressAppearances.get(output.address) || []
        list.push({ role: 'output', txid: tx.txid })
        addressAppearances.set(output.address, list)
      }
    })
  }

  for (const tx of txById.values()) {
    const { inputs, outputs } = tx

    const inputAddresses = [
      ...new Set(inputs.map((input) => input?.address).filter(Boolean))
    ]
    if (inputAddresses.length > 1) {
      for (let i = 1; i < inputAddresses.length; i += 1) {
        unionFind.union(inputAddresses[0], inputAddresses[i])
      }
      addFinding(findings, {
        address: null,
        code: 'common_input_ownership',
        message: `Transaction ${tx.txid.slice(0, 12)}… spends ${inputAddresses.length} input addresses together, linking them as one cluster under the common-input-ownership heuristic.`,
        outpoint: null,
        severity: 'medium',
        txid: tx.txid
      })
    }

    if (outputs.length === 2) {
      const labeled = outputs.filter(
        (output) =>
          getLabelInfo(labels, output?.address, output?.label).category !==
          'none'
      )
      const unlabeled = outputs.filter(
        (output) =>
          getLabelInfo(labels, output?.address, output?.label).category ===
          'none'
      )
      if (labeled.length === 1 && unlabeled.length === 1) {
        const change = unlabeled[0]
        const vout = outputs.indexOf(change)
        addFinding(findings, {
          address: change.address || null,
          code: 'possible_change_output',
          message: `Output ${tx.txid.slice(0, 12)}…:${vout} (${Number(change.valueSats || 0).toLocaleString('en-US')} sats) has no label while the other output is labeled, making it a likely change output.`,
          outpoint: `${tx.txid}:${vout}`,
          severity: 'low',
          txid: tx.txid
        })
      }
    }

    if (inputs.length >= 3 && outputs.length <= 2) {
      addFinding(findings, {
        address: null,
        code: 'consolidation_transaction',
        message: `Transaction ${tx.txid.slice(0, 12)}… consolidates ${inputs.length} inputs into ${outputs.length} output(s), creating a single on-chain cluster of the spent coins.`,
        outpoint: null,
        severity: 'medium',
        txid: tx.txid
      })
    }

    const values = outputs
      .map((output) => Number(output?.valueSats || 0))
      .filter((value) => value > 0)
    const hasEqualOutputs =
      new Set(values).size < values.length && values.length >= 2
    if (hasEqualOutputs) {
      addFinding(findings, {
        address: null,
        code: 'equal_output_mixing',
        message: `Transaction ${tx.txid.slice(0, 12)}… contains multiple equal-value outputs, a pattern consistent with CoinJoin or batched payouts.`,
        outpoint: null,
        severity: 'low',
        txid: tx.txid
      })
    }

    for (const output of outputs) {
      const value = Number(output?.valueSats || 0)
      if (!output || value <= 0) {
        continue
      }
      const vout = outputs.indexOf(output)
      const outpoint = `${tx.txid}:${vout}`
      if (value <= DUST_THRESHOLD_SATS) {
        addFinding(findings, {
          address: output.address || null,
          code: 'dust_output',
          message: `Output ${shortOutpoint(outpoint)} (${value} sats) is at or below the dust threshold (${DUST_THRESHOLD_SATS} sats).`,
          outpoint,
          severity: 'medium',
          txid: tx.txid
        })
      } else if (value < TOXIC_CHANGE_THRESHOLD_SATS) {
        addFinding(findings, {
          address: output.address || null,
          code: 'small_change_output',
          message: `Output ${shortOutpoint(outpoint)} (${value} sats) is small change (< ${TOXIC_CHANGE_THRESHOLD_SATS} sats) that can leak cluster ownership if consolidated later.`,
          outpoint,
          severity: 'low',
          txid: tx.txid
        })
      }
      if (
        value >= ROUND_AMOUNT_MODULO_SATS &&
        value % ROUND_AMOUNT_MODULO_SATS === 0
      ) {
        addFinding(findings, {
          address: output.address || null,
          code: 'round_number_output',
          message: `Output ${shortOutpoint(outpoint)} is a round ${value.toLocaleString('en-US')} sats, making it easier to distinguish from change.`,
          outpoint,
          severity: 'low',
          txid: tx.txid
        })
      }
    }
  }

  const peelTransactions = [...txById.values()].filter(
    (tx) => tx.inputs.length === 1 && tx.outputs.length === 2
  )
  if (peelTransactions.length >= 2) {
    addFinding(findings, {
      address: null,
      code: 'peel_chain_pattern',
      message: `${peelTransactions.length} single-input two-output transactions form a peel-chain-like pattern that can be followed on-chain across hops.`,
      outpoint: null,
      severity: 'low',
      txid: null
    })
  }

  for (const [address, appearances] of addressAppearances.entries()) {
    if (appearances.length > 1) {
      addFinding(findings, {
        address,
        code: 'address_reuse',
        message: `Address ${address} appears in ${appearances.length} transaction inputs/outputs, linking those transactions on-chain.`,
        outpoint: null,
        severity: 'medium',
        txid: null
      })
    }
    const labelInfo = getLabelInfo(labels, address, null)
    if (labelInfo.category === 'sanctions') {
      addFinding(findings, {
        address,
        code: 'sanctions_label',
        message: `Address ${address} is labeled as a sanctioned or blocked entity in the supplied data.`,
        outpoint: null,
        severity: 'critical',
        txid: null
      })
    }
    if (labelInfo.category === 'mixer') {
      addFinding(findings, {
        address,
        code: 'mixer_label',
        message: `Address ${address} is labeled as a mixer or CoinJoin service in the supplied data.`,
        outpoint: null,
        severity: 'high',
        txid: null
      })
    }
  }

  const clusters = []
  const clusterByRoot = new Map()
  for (const address of addressAppearances.keys()) {
    const root = unionFind.find(address)
    const list = clusterByRoot.get(root) || []
    list.push(address)
    clusterByRoot.set(root, list)
  }
  let clusterIndex = 1
  for (const addresses of clusterByRoot.values()) {
    clusters.push({
      addresses: addresses.toSorted(),
      id: `C${clusterIndex}`
    })
    clusterIndex += 1
  }

  let startTxIds = []
  if (typeof target === 'string' && target.length > 0) {
    if (target.includes(':')) {
      const output = outputByOutpoint.get(target)
      if (output) {
        startTxIds = [output.txid]
      }
    } else {
      startTxIds = [...txById.values()]
        .filter((tx) => tx.outputs.some((output) => output?.address === target))
        .map((tx) => tx.txid)
    }
  }

  const exposureByKey = new Map()
  if (startTxIds.length > 0) {
    const seenTxIds = new Set()
    const queue = startTxIds.map((txid) => ({ hops: 0, txid }))
    while (queue.length > 0) {
      const current = queue.shift()
      if (seenTxIds.has(current.txid)) {
        continue
      }
      seenTxIds.add(current.txid)
      const tx = txById.get(current.txid)
      if (!tx) {
        continue
      }
      for (const input of tx.inputs) {
        if (!input) {
          continue
        }
        const previous = input.outpoint
          ? outputByOutpoint.get(input.outpoint)
          : null
        const address = input.address || previous?.address || null
        const labelInfo = getLabelInfo(
          labels,
          address,
          input.label || previous?.label
        )
        const hops = current.hops + 1
        if (
          (labelInfo.category === 'sanctions' ||
            labelInfo.category === 'mixer' ||
            labelInfo.category === 'exchange') &&
          hops <= maxHops
        ) {
          const key = `${labelInfo.category}:${address || 'unknown'}:${hops}`
          if (!exposureByKey.has(key)) {
            exposureByKey.set(key, {
              address,
              category: labelInfo.category,
              entity: labelInfo.entity || null,
              hops,
              severity: EXPOSURE_SEVERITIES[labelInfo.category]
            })
          }
        }
        if (hops < maxHops && previous?.txid && !seenTxIds.has(previous.txid)) {
          queue.push({ hops, txid: previous.txid })
        }
      }
    }
  }

  const exposure = [...exposureByKey.values()].toSorted(
    (a, b) => a.hops - b.hops
  )

  for (const item of exposure) {
    addFinding(findings, {
      address: item.address,
      code: `${item.category}_exposure`,
      message: `Input address ${item.address || 'unknown'} is labeled as ${item.category}${item.entity ? ` (${item.entity})` : ''} at ${item.hops} hop(s) behind the target.`,
      outpoint: null,
      severity: item.severity,
      txid: null
    })
  }

  const exposureCategories = new Set(exposure.map((item) => item.category))
  const exposedAddresses = new Set(
    exposure.map((item) => item.address).filter(Boolean)
  )
  const targetProvided = typeof target === 'string' && target.length > 0
  const factorsByCode = new Map()
  for (const finding of findings) {
    const baseWeight = RISK_WEIGHTS[finding.code]
    const duplicatesExposure =
      (finding.code === 'sanctions_label' &&
        exposureCategories.has('sanctions')) ||
      (finding.code === 'mixer_label' && exposureCategories.has('mixer'))
    const unrelatedEntityLabel =
      targetProvided &&
      (finding.code === 'sanctions_label' || finding.code === 'mixer_label') &&
      !exposedAddresses.has(finding.address)
    if (
      baseWeight &&
      !duplicatesExposure &&
      !unrelatedEntityLabel &&
      !factorsByCode.has(finding.code)
    ) {
      factorsByCode.set(finding.code, {
        code: finding.code,
        detail: finding.message,
        weight: baseWeight
      })
    }
  }
  for (const item of exposure) {
    const key = `${item.category}_exposure`
    const base = EXPOSURE_WEIGHTS[item.category]
    if (!base) {
      continue
    }
    const decayed = Math.max(base - (item.hops - 1) * 10, Math.ceil(base / 2))
    const existing = factorsByCode.get(key)
    if (!existing || decayed > existing.weight) {
      factorsByCode.set(key, {
        code: key,
        detail: `${item.category} exposure at ${item.hops} hop(s)`,
        weight: decayed
      })
    }
  }

  const factors = [...factorsByCode.values()].toSorted(
    (a, b) => b.weight - a.weight
  )
  const score = Math.min(
    100,
    factors.reduce((sum, factor) => sum + factor.weight, 0)
  )
  let level = 'clean'
  if (score >= 80) {
    level = 'critical'
  } else if (score >= 45) {
    level = 'high'
  } else if (score >= 20) {
    level = 'medium'
  } else if (score > 0) {
    level = 'low'
  }

  return {
    clusters,
    disclaimer: CHAIN_ANALYSIS_DISCLAIMER,
    exposure,
    findings,
    risk: {
      factors,
      level,
      score
    },
    summary: {
      findingCount: findings.length,
      transactionCount: txById.size
    }
  }
}

export function formatChainAnalysis(analysis) {
  const lines = [
    `Risk level: ${analysis.risk.level.toUpperCase()} (heuristic score ${analysis.risk.score}/100).`,
    analysis.clusters.length > 0
      ? `Clusters: ${analysis.clusters
          .map((cluster) => `${cluster.id} = ${cluster.addresses.join(', ')}`)
          .join('; ')}.`
      : 'Clusters: none detected.',
    analysis.exposure.length > 0
      ? `Entity exposure: ${analysis.exposure
          .map(
            (item) =>
              `${item.category}${item.entity ? ` (${item.entity})` : ''} at ${item.hops} hop(s)`
          )
          .join('; ')}.`
      : 'Entity exposure: no labeled source entity found within range.',
    analysis.findings.length > 0
      ? `Findings: ${analysis.findings
          .map((finding) => `[${finding.severity}] ${finding.message}`)
          .join(' ')}`
      : 'Findings: no notable heuristics triggered.',
    `Disclaimer: ${analysis.disclaimer}`
  ]
  return lines.join('\n')
}
