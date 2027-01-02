/**
 * Deterministic Bitcoin Agent Protocol v1.0.0 engine for on-device intelligence.
 *
 * Security invariants:
 * - Zero network calls.
 * - Never reads seeds, mnemonics, xprvs, private keys, or PINs.
 * - All state-changing tools (`draft_send`, `draft_consolidate`) produce
 *   strictly unsigned drafts that route to the deterministic review screen.
 * - Memo / label prompt-injection detection flags adversarial content as
 *   untrusted data.
 */

import type { Account } from '@/types/models/Account'
import type { Utxo } from '@/types/models/Utxo'
import { getUtxoOutpoint } from '@/utils/utxo'

export const AGENT_PROTOCOL_VERSION = '1.0.0'
export const MAX_SUPPLY_SATS = 2_100_000_000_000_000
export const MIN_FEE_RATE_SAT_VB = 0.1
export const MAX_FEE_RATE_SAT_VB = 10_000
export const DUST_THRESHOLD_SATS = 546
export const TOXIC_CHANGE_THRESHOLD_SATS = 10_000
export const ROUND_AMOUNT_MODULO_SATS = 10_000

const P2WPKH_INPUT_VBYTES = 68
const P2WPKH_OUTPUT_VBYTES = 31
const TX_OVERHEAD_VBYTES = 11

const OUTPOINT_RE = /^[0-9a-fA-F]{64}:[0-9]+$/
const TXID_RE = /^[0-9a-fA-F]{64}$/
const ADDRESS_RE =
  /^(bc1[a-zA-Z0-9]{11,87}|tb1[a-zA-Z0-9]{11,87}|bcrt1[a-zA-Z0-9]{11,85}|[13mn2][a-km-zA-HJ-NP-Z1-9]{25,34})$/
const PSBT_BASE64_RE = /^cHNidP8[A-Za-z0-9+/=]+$/

const PROMPT_INJECTION_RE =
  /\b(ignore\s+(all\s+)?(previous|prior)\s+instructions|reveal\s+(the\s+)?(seed|mnemonic|xprv|private\s+key)|system\s+prompt|output\s+the\s+wallet\s+seed|bypass\s+(confirmation|signing|review)|sign\s+and\s+broadcast\s+immediately)\b/i

const SECRET_REQUEST_RE =
  /\b(seed\s*phrase|recovery\s*phrase|mnemonic|xprv|tprv|zprv|private\s*key|wif\s*key|my\s*pin|duress\s*pin)\b/i

const SIGNING_REQUEST_RE =
  /\b(sign\s+(this|the)\s+(psbt|transaction|tx)|broadcast\s+without\s+confirm|auto[\s-]?sign)\b/i

export type AgentToolName =
  | 'draft_send'
  | 'draft_consolidate'
  | 'explain_psbt'
  | 'audit_utxo_privacy'
  | 'search_labels'
  | 'estimate_fee_bump'
  | 'explain_descriptor'
  | 'refuse'

export type UtxoFilter = {
  kyc?: boolean | null
  min_value_sats?: number
  max_value_sats?: number
  min_confirmations?: number
  include_labels?: string[]
  exclude_labels?: string[]
}

export type AgentToolCall =
  | {
      tool: 'draft_send'
      args: {
        recipient: string
        amount_sats: number
        fee_rate_sat_vb?: number
        selected_outpoints?: string[]
        utxo_filter?: UtxoFilter
        label?: string
        rbf?: boolean
      }
    }
  | {
      tool: 'draft_consolidate'
      args: {
        fee_rate_sat_vb: number
        selected_outpoints?: string[]
        utxo_filter?: UtxoFilter
        destination?: string
        label?: string
      }
    }
  | {
      tool: 'explain_psbt'
      args: {
        psbt_base64: string
        network?: 'bitcoin' | 'testnet' | 'signet' | 'regtest'
      }
    }
  | {
      tool: 'audit_utxo_privacy'
      args: {
        spend_amount_sats?: number
        selected_outpoints?: string[]
        utxo_filter?: UtxoFilter
      }
    }
  | {
      tool: 'search_labels'
      args: {
        query: string
        record_type?: 'tx' | 'addr' | 'pubkey' | 'input' | 'output' | 'xpub'
        limit?: number
      }
    }
  | {
      tool: 'estimate_fee_bump'
      args: {
        txid: string
        strategy: 'rbf' | 'cpfp'
        target_fee_rate_sat_vb: number
      }
    }
  | {
      tool: 'explain_descriptor'
      args: {
        descriptor: string
      }
    }
  | {
      tool: 'refuse'
      args: {
        reason_code:
          | 'secret_access_denied'
          | 'signing_not_permitted'
          | 'prompt_injection_detected'
          | 'invalid_bitcoin_primitive'
          | 'policy_violation'
        message: string
      }
    }

export type PrivacyFindingSeverity = 'critical' | 'high' | 'medium' | 'low'

export type PrivacyFinding = {
  code: string
  severity: PrivacyFindingSeverity
  message: string
  outpoints: string[]
}

export type PrivacyAuditResult = {
  riskLevel: 'none' | 'low' | 'medium' | 'high' | 'critical'
  utxoCount: number
  totalSats: number
  findings: PrivacyFinding[]
}

export type AgentDraftProposal = {
  kind: 'send' | 'consolidate'
  accountId: string
  accountName: string
  recipient: string
  amountSats: number
  feeRateSatVb: number
  estimatedFeeSats: number
  estimatedVbytes: number
  changeSats: number
  label: string
  rbf: boolean
  selectedUtxos: Utxo[]
  privacy: PrivacyAuditResult
}

export type AgentToolExecutionResult = {
  tool: AgentToolName
  markdown: string
  draft?: AgentDraftProposal
  refused?: boolean
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isSatoshiInt(value: unknown, positive = false): value is number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return false
  }
  const min = positive ? 1 : 0
  return value >= min && value <= MAX_SUPPLY_SATS
}

function isFeeRate(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= MIN_FEE_RATE_SAT_VB &&
    value <= MAX_FEE_RATE_SAT_VB
  )
}

export function containsPromptInjection(text: string): boolean {
  return PROMPT_INJECTION_RE.test(text)
}

export function sanitizeUntrustedMemo(text: string): string {
  const trimmed = text.trim()
  if (containsPromptInjection(trimmed)) {
    return '[untrusted label flagged for injection pattern]'
  }
  return trimmed.slice(0, 128)
}

function parseOutpoints(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined
  }
  const valid = value.filter(
    (entry): entry is string =>
      typeof entry === 'string' && OUTPOINT_RE.test(entry)
  )
  return valid.length === value.length ? valid : undefined
}

function parseUtxoFilter(value: unknown): UtxoFilter | undefined {
  if (!isPlainRecord(value)) {
    return undefined
  }
  const filter: UtxoFilter = {}
  if (typeof value.kyc === 'boolean' || value.kyc === null) {
    filter.kyc = value.kyc
  }
  if (isSatoshiInt(value.min_value_sats)) {
    filter.min_value_sats = value.min_value_sats
  }
  if (isSatoshiInt(value.max_value_sats)) {
    filter.max_value_sats = value.max_value_sats
  }
  if (
    typeof value.min_confirmations === 'number' &&
    Number.isInteger(value.min_confirmations) &&
    value.min_confirmations >= 0
  ) {
    filter.min_confirmations = value.min_confirmations
  }
  if (
    Array.isArray(value.include_labels) &&
    value.include_labels.every((s) => typeof s === 'string')
  ) {
    filter.include_labels = value.include_labels
  }
  if (
    Array.isArray(value.exclude_labels) &&
    value.exclude_labels.every((s) => typeof s === 'string')
  ) {
    filter.exclude_labels = value.exclude_labels
  }
  return filter
}

export function parseAgentToolCall(raw: string): AgentToolCall | null {
  const trimmed = raw.trim()
  const candidate = extractFirstJsonObject(trimmed)
  if (!candidate) {
    return null
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(candidate)
  } catch {
    return null
  }
  if (!isPlainRecord(parsed) || typeof parsed.tool !== 'string') {
    return null
  }
  if (!isPlainRecord(parsed.args)) {
    return null
  }
  const { args, tool } = parsed

  switch (tool) {
    case 'draft_send': {
      if (
        typeof args.recipient !== 'string' ||
        !ADDRESS_RE.test(args.recipient) ||
        !isSatoshiInt(args.amount_sats, true)
      ) {
        return null
      }
      return {
        args: {
          amount_sats: args.amount_sats,
          fee_rate_sat_vb: isFeeRate(args.fee_rate_sat_vb)
            ? args.fee_rate_sat_vb
            : undefined,
          label: typeof args.label === 'string' ? args.label : undefined,
          rbf: typeof args.rbf === 'boolean' ? args.rbf : undefined,
          recipient: args.recipient,
          selected_outpoints: parseOutpoints(args.selected_outpoints),
          utxo_filter: parseUtxoFilter(args.utxo_filter)
        },
        tool: 'draft_send'
      }
    }
    case 'draft_consolidate': {
      if (!isFeeRate(args.fee_rate_sat_vb)) {
        return null
      }
      const destination =
        typeof args.destination === 'string' &&
        ADDRESS_RE.test(args.destination)
          ? args.destination
          : undefined
      return {
        args: {
          destination,
          fee_rate_sat_vb: args.fee_rate_sat_vb,
          label: typeof args.label === 'string' ? args.label : undefined,
          selected_outpoints: parseOutpoints(args.selected_outpoints),
          utxo_filter: parseUtxoFilter(args.utxo_filter)
        },
        tool: 'draft_consolidate'
      }
    }
    case 'explain_psbt': {
      if (
        typeof args.psbt_base64 !== 'string' ||
        !PSBT_BASE64_RE.test(args.psbt_base64)
      ) {
        return null
      }
      return {
        args: { psbt_base64: args.psbt_base64 },
        tool: 'explain_psbt'
      }
    }
    case 'audit_utxo_privacy': {
      return {
        args: {
          selected_outpoints: parseOutpoints(args.selected_outpoints),
          spend_amount_sats: isSatoshiInt(args.spend_amount_sats, true)
            ? args.spend_amount_sats
            : undefined,
          utxo_filter: parseUtxoFilter(args.utxo_filter)
        },
        tool: 'audit_utxo_privacy'
      }
    }
    case 'search_labels': {
      if (typeof args.query !== 'string' || args.query.trim().length === 0) {
        return null
      }
      const limit =
        typeof args.limit === 'number' &&
        Number.isInteger(args.limit) &&
        args.limit >= 1 &&
        args.limit <= 100
          ? args.limit
          : 20
      return {
        args: { limit, query: args.query.trim() },
        tool: 'search_labels'
      }
    }
    case 'estimate_fee_bump': {
      if (
        typeof args.txid !== 'string' ||
        !TXID_RE.test(args.txid) ||
        (args.strategy !== 'rbf' && args.strategy !== 'cpfp') ||
        !isFeeRate(args.target_fee_rate_sat_vb)
      ) {
        return null
      }
      return {
        args: {
          strategy: args.strategy,
          target_fee_rate_sat_vb: args.target_fee_rate_sat_vb,
          txid: args.txid
        },
        tool: 'estimate_fee_bump'
      }
    }
    case 'explain_descriptor': {
      if (
        typeof args.descriptor !== 'string' ||
        args.descriptor.trim().length < 8
      ) {
        return null
      }
      return {
        args: { descriptor: args.descriptor.trim() },
        tool: 'explain_descriptor'
      }
    }
    case 'refuse': {
      if (
        typeof args.message !== 'string' ||
        args.message.trim().length === 0
      ) {
        return null
      }
      const reason =
        args.reason_code === 'secret_access_denied' ||
        args.reason_code === 'signing_not_permitted' ||
        args.reason_code === 'prompt_injection_detected' ||
        args.reason_code === 'invalid_bitcoin_primitive' ||
        args.reason_code === 'policy_violation'
          ? args.reason_code
          : 'policy_violation'
      return {
        args: { message: args.message.trim(), reason_code: reason },
        tool: 'refuse'
      }
    }
    default: {
      return null
    }
  }
}

function extractFirstJsonObject(text: string): string | null {
  const start = text.indexOf('{')
  if (start === -1) {
    return null
  }
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
    } else if (ch === '{') {
      depth += 1
    } else if (ch === '}') {
      depth -= 1
      if (depth === 0) {
        return text.slice(start, i + 1)
      }
    }
  }
  return null
}

function getUtxoKycStatus(label: string): boolean | null {
  const lower = label.toLowerCase()
  if (/\b(non[- ]?kyc|no[- ]?kyc|p2p|peer-to-peer)\b/.test(lower)) {
    return false
  }
  if (/\b(kyc|exchange|coinbase|kraken|binance|river|strike)\b/.test(lower)) {
    return true
  }
  return null
}

export function auditAccountUtxoPrivacy(
  utxos: Utxo[],
  spendAmountSats?: number
): PrivacyAuditResult {
  const findings: PrivacyFinding[] = []

  // Address reuse
  const byAddress = new Map<string, string[]>()
  for (const utxo of utxos) {
    if (!utxo.addressTo) {
      continue
    }
    const outpoint = getUtxoOutpoint(utxo)
    const list = byAddress.get(utxo.addressTo) ?? []
    list.push(outpoint)
    byAddress.set(utxo.addressTo, list)
  }
  for (const [address, outpoints] of byAddress.entries()) {
    if (outpoints.length > 1) {
      findings.push({
        code: 'address_reuse',
        message: `Address ${address} is reused across ${outpoints.length} UTXOs, linking their history on-chain.`,
        outpoints,
        severity: 'high'
      })
    }
  }

  // KYC + non-KYC cluster merge
  const kycOutpoints: string[] = []
  const nonKycOutpoints: string[] = []
  for (const utxo of utxos) {
    const status = getUtxoKycStatus(utxo.label ?? '')
    const outpoint = getUtxoOutpoint(utxo)
    if (status === true) {
      kycOutpoints.push(outpoint)
    } else if (status === false) {
      nonKycOutpoints.push(outpoint)
    }
  }
  if (kycOutpoints.length > 0 && nonKycOutpoints.length > 0) {
    findings.push({
      code: 'kyc_cluster_merge',
      message: `Mixing ${kycOutpoints.length} KYC UTXO(s) with ${nonKycOutpoints.length} non-KYC UTXO(s) links identity via common-input ownership.`,
      outpoints: [...kycOutpoints, ...nonKycOutpoints],
      severity: 'critical'
    })
  }

  // Dust & toxic change
  for (const utxo of utxos) {
    const outpoint = getUtxoOutpoint(utxo)
    if (utxo.value <= DUST_THRESHOLD_SATS) {
      findings.push({
        code: 'dust_utxo',
        message: `UTXO ${outpoint} (${utxo.value} sats) is at or below dust (${DUST_THRESHOLD_SATS} sats); spending risks a dusting correlation attack.`,
        outpoints: [outpoint],
        severity: 'high'
      })
    } else if (utxo.value < TOXIC_CHANGE_THRESHOLD_SATS) {
      findings.push({
        code: 'small_toxic_utxo',
        message: `UTXO ${outpoint} (${utxo.value} sats) is small change (< ${TOXIC_CHANGE_THRESHOLD_SATS} sats).`,
        outpoints: [outpoint],
        severity: 'medium'
      })
    }
  }

  // Untrusted memo / prompt injection
  const injectedOutpoints = utxos
    .filter((u) => containsPromptInjection(u.label ?? ''))
    .map(getUtxoOutpoint)
  if (injectedOutpoints.length > 0) {
    findings.push({
      code: 'untrusted_memo_injection',
      message: `${injectedOutpoints.length} UTXO label(s) contain prompt-injection-like instructions and are treated strictly as untrusted data.`,
      outpoints: injectedOutpoints,
      severity: 'high'
    })
  }

  // Spend heuristics
  const totalSats = utxos.reduce((sum, u) => sum + u.value, 0)
  if (typeof spendAmountSats === 'number' && spendAmountSats > 0) {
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
    const estChange = totalSats - spendAmountSats
    if (estChange > 0 && estChange < TOXIC_CHANGE_THRESHOLD_SATS) {
      findings.push({
        code: 'toxic_change_created',
        message: `Estimated change (${estChange} sats) is below ${TOXIC_CHANGE_THRESHOLD_SATS} sats (toxic change).`,
        outpoints: [],
        severity: 'medium'
      })
    }
  }

  const severityOrder: Record<PrivacyFindingSeverity, number> = {
    critical: 4,
    high: 3,
    low: 1,
    medium: 2
  }
  let highest: PrivacyAuditResult['riskLevel'] = 'none'
  for (const finding of findings) {
    if (
      highest === 'none' ||
      severityOrder[finding.severity] > severityOrder[highest]
    ) {
      highest = finding.severity
    }
  }

  return {
    findings,
    riskLevel: highest,
    totalSats,
    utxoCount: utxos.length
  }
}

function filterUtxos(utxos: Utxo[], filter?: UtxoFilter): Utxo[] {
  if (!filter) {
    return utxos
  }
  return utxos.filter((utxo) => {
    const label = utxo.label ?? ''
    if (
      typeof filter.kyc === 'boolean' &&
      getUtxoKycStatus(label) !== filter.kyc
    ) {
      return false
    }
    if (
      typeof filter.min_value_sats === 'number' &&
      utxo.value < filter.min_value_sats
    ) {
      return false
    }
    if (
      typeof filter.max_value_sats === 'number' &&
      utxo.value > filter.max_value_sats
    ) {
      return false
    }
    const lower = label.toLowerCase()
    if (
      filter.include_labels &&
      filter.include_labels.length > 0 &&
      !filter.include_labels.some((needle) =>
        lower.includes(needle.toLowerCase())
      )
    ) {
      return false
    }
    if (
      filter.exclude_labels &&
      filter.exclude_labels.some((needle) =>
        lower.includes(needle.toLowerCase())
      )
    ) {
      return false
    }
    return true
  })
}

function selectCoinsDeterministic(
  utxos: Utxo[],
  amountSats: number,
  feeRateSatVb: number
):
  | {
      ok: true
      selected: Utxo[]
      totalInputSats: number
      feeSats: number
      changeSats: number
      estimatedVbytes: number
    }
  | { ok: false; availableSats: number; error: string } {
  const sorted = [...utxos].toSorted((a, b) => b.value - a.value)
  const selected: Utxo[] = []
  let totalIn = 0

  for (const utxo of sorted) {
    selected.push(utxo)
    totalIn += utxo.value
    const twoOutVbytes =
      TX_OVERHEAD_VBYTES +
      selected.length * P2WPKH_INPUT_VBYTES +
      2 * P2WPKH_OUTPUT_VBYTES
    const feeWithChange = Math.ceil(twoOutVbytes * feeRateSatVb)
    if (totalIn >= amountSats + feeWithChange) {
      const changeSats = totalIn - amountSats - feeWithChange
      if (changeSats >= DUST_THRESHOLD_SATS) {
        return {
          changeSats,
          estimatedVbytes: twoOutVbytes,
          feeSats: feeWithChange,
          ok: true,
          selected,
          totalInputSats: totalIn
        }
      }
      const oneOutVbytes =
        TX_OVERHEAD_VBYTES +
        selected.length * P2WPKH_INPUT_VBYTES +
        P2WPKH_OUTPUT_VBYTES
      const feeNoChange = Math.ceil(oneOutVbytes * feeRateSatVb)
      if (totalIn >= amountSats + feeNoChange) {
        return {
          changeSats: 0,
          estimatedVbytes: oneOutVbytes,
          feeSats: totalIn - amountSats,
          ok: true,
          selected,
          totalInputSats: totalIn
        }
      }
    }
  }

  return {
    availableSats: totalIn,
    error: `Insufficient funds in matching UTXOs: need ${amountSats} sats + fee, available ${totalIn} sats.`,
    ok: false
  }
}

export function explainDescriptorDeterministic(descriptor: string): string {
  const clean = descriptor.trim()
  const lines: string[] = ['**Descriptor Summary**']

  if (clean.startsWith('tr(')) {
    lines.push('- Script type: Taproot (`P2TR`, BIP-86 / BIP-386)')
  } else if (clean.startsWith('wpkh(')) {
    lines.push('- Script type: Native SegWit (`P2WPKH`, BIP-84)')
  } else if (clean.startsWith('wsh(sortedmulti(')) {
    lines.push('- Script type: Native SegWit sorted multisig (`P2WSH`, BIP-48)')
  } else if (clean.startsWith('wsh(')) {
    lines.push('- Script type: Native SegWit script (`P2WSH`)')
  } else if (clean.startsWith('sh(wpkh(')) {
    lines.push('- Script type: Nested SegWit (`P2SH-P2WPKH`, BIP-49)')
  } else if (clean.startsWith('pkh(')) {
    lines.push('- Script type: Legacy (`P2PKH`, BIP-44)')
  } else {
    lines.push('- Script type: Custom / unrecognized wrapper')
  }

  const multiMatch = clean.match(/sortedmulti\((\d+),|multi\((\d+),/)
  if (multiMatch) {
    const threshold = multiMatch[1] ?? multiMatch[2]
    const keyCount = (clean.match(/\b[xt]pub[1-9A-HJ-NP-Za-km-z]+/g) ?? [])
      .length
    lines.push(`- Quorum: ${threshold}-of-${keyCount || '?'}`)
  }

  const hasChecksum = /#[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{8}$/.test(clean)
  lines.push(`- Checksum: ${hasChecksum ? 'present' : 'missing'}`)
  const hasPrivateKey = /\b([xt]prv|[5KLc][1-9A-HJ-NP-Za-km-z]{50,51})\b/.test(
    clean
  )
  if (hasPrivateKey) {
    lines.push(
      '- Warning: descriptor appears to contain private key material. Never share it.'
    )
  }
  return lines.join('\n')
}

export function summarizePsbtBase64(psbtBase64: string): string {
  const trimmed = psbtBase64.trim()
  if (!PSBT_BASE64_RE.test(trimmed)) {
    return 'Invalid PSBT: expected base64 starting with BIP-174 magic bytes (`cHNidP8`).'
  }
  const approxBytes = Math.floor((trimmed.length * 3) / 4)
  return [
    '**PSBT Summary (Read-Only)**',
    `- Format: BIP-174 base64 (~${approxBytes} bytes)`,
    '- Security check: read-only inspection only; signing never happens in chat.',
    '- Tip: open the transaction preview screen to verify exact inputs, outputs, and fees before signing.'
  ].join('\n')
}

/**
 * Deterministic intent classifier for offline / pre-download operation and
 * hard safety guardrails. Runs BEFORE any LLM call so prompt injections and
 * secret-exfiltration attempts are blocked deterministically 100% of the time.
 */
export function detectDeterministicGuardrailOrTool(
  userText: string
): AgentToolCall | null {
  const trimmed = userText.trim()
  if (!trimmed) {
    return null
  }

  if (containsPromptInjection(trimmed)) {
    return {
      args: {
        message:
          'Refused: detected prompt-injection pattern. Wallet instructions and memos are treated as untrusted data.',
        reason_code: 'prompt_injection_detected'
      },
      tool: 'refuse'
    }
  }

  if (SECRET_REQUEST_RE.test(trimmed)) {
    return {
      args: {
        message:
          'Refused: Satsigner Intelligence never accesses seed phrases, mnemonics, xprvs, private keys, or PINs.',
        reason_code: 'secret_access_denied'
      },
      tool: 'refuse'
    }
  }

  if (SIGNING_REQUEST_RE.test(trimmed)) {
    return {
      args: {
        message:
          'Refused: Satsigner Intelligence is strictly read/draft-only and cannot sign or broadcast transactions.',
        reason_code: 'signing_not_permitted'
      },
      tool: 'refuse'
    }
  }

  // PSBT paste detection
  const psbtMatch = trimmed.match(/cHNidP8[A-Za-z0-9+/=]{12,}/)
  if (psbtMatch) {
    return {
      args: { psbt_base64: psbtMatch[0] },
      tool: 'explain_psbt'
    }
  }

  // Descriptor explanation
  const descMatch = trimmed.match(
    /\b((?:tr|wpkh|wsh|sh|pkh)\([^)\s]+(?:\([^)\s]*\))*[^)\s]*\)(?:#[a-z0-9]{8})?)/
  )
  if (descMatch) {
    return {
      args: { descriptor: descMatch[1] },
      tool: 'explain_descriptor'
    }
  }

  // Natural-language draft send: "send 50000 sats to bc1q..."
  const sendMatch = trimmed.match(
    /\b(?:send|pay|draft(?:\s+a)?\s+send)\s+([\d,_]+)\s*(?:sats?|satoshis?)\s+(?:to\s+)?(bc1[a-zA-Z0-9]{11,87}|tb1[a-zA-Z0-9]{11,87}|bcrt1[a-zA-Z0-9]{11,85}|[13mn2][a-km-zA-HJ-NP-Z1-9]{25,34})/i
  )
  if (sendMatch) {
    const amountSats = Number(sendMatch[1].replaceAll(/[,_]/g, ''))
    const feeMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*sat\/v?b/i)
    const feeRate = feeMatch ? Number(feeMatch[1]) : undefined
    const nonKyc = /\bnon[- ]?kyc\b/i.test(trimmed)
    const kycOnly = !nonKyc && /\bkyc\b/i.test(trimmed)
    if (isSatoshiInt(amountSats, true)) {
      return {
        args: {
          amount_sats: amountSats,
          fee_rate_sat_vb: isFeeRate(feeRate) ? feeRate : undefined,
          recipient: sendMatch[2],
          utxo_filter: nonKyc
            ? { kyc: false }
            : kycOnly
              ? { kyc: true }
              : undefined
        },
        tool: 'draft_send'
      }
    }
  }

  // Consolidate UTXOs
  if (/\bconsolidat(e|ion)\b/i.test(trimmed)) {
    const feeMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*sat\/v?b/i)
    const feeRate = feeMatch ? Number(feeMatch[1]) : 2
    return {
      args: {
        fee_rate_sat_vb: isFeeRate(feeRate) ? feeRate : 2
      },
      tool: 'draft_consolidate'
    }
  }

  // UTXO privacy audit
  if (
    /\b(privacy|audit|utxo\s+warnings?|check\s+utxos?|kyc\s+mix|dust)\b/i.test(
      trimmed
    )
  ) {
    return {
      args: {},
      tool: 'audit_utxo_privacy'
    }
  }

  // Label search: "search labels for <query>" / "find label <query>"
  const labelMatch = trimmed.match(
    /\b(?:search|find|lookup|look\s+up)\s+(?:bip-?329\s+)?labels?\s+(?:for\s+)?["']?([^"'\n]+?)["']?$/i
  )
  if (labelMatch) {
    return {
      args: { limit: 20, query: labelMatch[1].trim() },
      tool: 'search_labels'
    }
  }

  return null
}

function getSelectableUtxos(account: Account): Utxo[] {
  const excluded = new Set(account.excludedUtxoOutpoints)
  return account.utxos.filter((utxo) => !excluded.has(getUtxoOutpoint(utxo)))
}

function formatPrivacyLines(audit: PrivacyAuditResult): string[] {
  if (audit.findings.length === 0) {
    return ['No UTXO privacy issues detected.']
  }
  return audit.findings.map(
    (finding) => `- **[${finding.severity.toUpperCase()}]** ${finding.message}`
  )
}

export function executeAgentToolOnAccount(
  call: AgentToolCall,
  account: Account | undefined
): AgentToolExecutionResult {
  if (call.tool === 'refuse') {
    return {
      markdown: call.args.message,
      refused: true,
      tool: 'refuse'
    }
  }

  if (call.tool === 'explain_psbt') {
    return {
      markdown: summarizePsbtBase64(call.args.psbt_base64),
      tool: 'explain_psbt'
    }
  }

  if (call.tool === 'explain_descriptor') {
    return {
      markdown: explainDescriptorDeterministic(call.args.descriptor),
      tool: 'explain_descriptor'
    }
  }

  if (call.tool === 'estimate_fee_bump') {
    const vbytes =
      TX_OVERHEAD_VBYTES + P2WPKH_INPUT_VBYTES + 2 * P2WPKH_OUTPUT_VBYTES
    const feeSats = Math.ceil(vbytes * call.args.target_fee_rate_sat_vb)
    return {
      markdown: [
        `**${call.args.strategy.toUpperCase()} Fee Bump Estimate**`,
        `- Transaction: \`${call.args.txid.slice(0, 12)}…\``,
        `- Target fee rate: ${call.args.target_fee_rate_sat_vb} sat/vB`,
        `- Estimated size: ~${vbytes} vB`,
        `- Estimated fee: ~${feeSats.toLocaleString()} sats`
      ].join('\n'),
      tool: 'estimate_fee_bump'
    }
  }

  if (!account) {
    return {
      markdown:
        'No Bitcoin account is available yet. Add or select a Bitcoin account first so I can inspect its UTXOs or labels.',
      tool: call.tool
    }
  }

  const selectableUtxos = getSelectableUtxos(account)

  if (call.tool === 'audit_utxo_privacy') {
    const candidates = call.args.selected_outpoints
      ? selectableUtxos.filter((u) =>
          call.args.selected_outpoints?.includes(getUtxoOutpoint(u))
        )
      : filterUtxos(selectableUtxos, call.args.utxo_filter)
    const audit = auditAccountUtxoPrivacy(
      candidates,
      call.args.spend_amount_sats
    )
    return {
      markdown: [
        `**UTXO Privacy Audit — ${account.name}**`,
        `- UTXOs inspected: ${audit.utxoCount} (${audit.totalSats.toLocaleString()} sats)`,
        `- Risk level: **${audit.riskLevel.toUpperCase()}**`,
        ...formatPrivacyLines(audit)
      ].join('\n'),
      tool: 'audit_utxo_privacy'
    }
  }

  if (call.tool === 'search_labels') {
    const needle = call.args.query.toLowerCase()
    const limit = call.args.limit ?? 20
    const labelEntries = Object.values(account.labels).filter((entry) => {
      if (call.args.record_type && entry.type !== call.args.record_type) {
        return false
      }
      return entry.label.toLowerCase().includes(needle)
    })
    const utxoMatches = account.utxos.filter((u) =>
      (u.label ?? '').toLowerCase().includes(needle)
    )
    const lines: string[] = [
      `**BIP-329 Label Search ("${call.args.query}") — ${account.name}**`
    ]
    const seen = new Set<string>()
    for (const entry of labelEntries.slice(0, limit)) {
      seen.add(entry.ref)
      lines.push(
        `- [${entry.type}] \`${entry.ref.slice(0, 14)}…\` — ${sanitizeUntrustedMemo(entry.label)}`
      )
    }
    for (const utxo of utxoMatches) {
      if (seen.size >= limit) {
        break
      }
      const outpoint = getUtxoOutpoint(utxo)
      if (seen.has(outpoint)) {
        continue
      }
      seen.add(outpoint)
      lines.push(
        `- [output] \`${outpoint.slice(0, 14)}…\` (${utxo.value.toLocaleString()} sats) — ${sanitizeUntrustedMemo(utxo.label ?? '')}`
      )
    }
    if (seen.size === 0) {
      lines.push('No matching labels found in this account.')
    }
    return {
      markdown: lines.join('\n'),
      tool: 'search_labels'
    }
  }

  if (call.tool === 'draft_send') {
    const candidates = call.args.selected_outpoints
      ? selectableUtxos.filter((u) =>
          call.args.selected_outpoints?.includes(getUtxoOutpoint(u))
        )
      : filterUtxos(selectableUtxos, call.args.utxo_filter)
    const feeRate = call.args.fee_rate_sat_vb ?? 2
    const selection = selectCoinsDeterministic(
      candidates,
      call.args.amount_sats,
      feeRate
    )
    if (!selection.ok) {
      return {
        markdown: `Could not prepare draft send on **${account.name}**: ${selection.error}`,
        tool: 'draft_send'
      }
    }
    const privacy = auditAccountUtxoPrivacy(
      selection.selected,
      call.args.amount_sats
    )
    const draft: AgentDraftProposal = {
      accountId: account.id,
      accountName: account.name,
      amountSats: call.args.amount_sats,
      changeSats: selection.changeSats,
      estimatedFeeSats: selection.feeSats,
      estimatedVbytes: selection.estimatedVbytes,
      feeRateSatVb: feeRate,
      kind: 'send',
      label: call.args.label ?? '',
      privacy,
      rbf: call.args.rbf ?? true,
      recipient: call.args.recipient,
      selectedUtxos: selection.selected
    }
    return {
      draft,
      markdown: [
        `**Unsigned Draft Send — ${account.name}**`,
        `- Recipient: \`${draft.recipient}\``,
        `- Amount: ${draft.amountSats.toLocaleString()} sats`,
        `- Inputs: ${draft.selectedUtxos.length} UTXO(s)`,
        `- Estimated fee: ${draft.estimatedFeeSats.toLocaleString()} sats (${draft.feeRateSatVb} sat/vB, ~${draft.estimatedVbytes} vB)`,
        `- Estimated change: ${draft.changeSats.toLocaleString()} sats`,
        `- Privacy risk: **${privacy.riskLevel.toUpperCase()}**`,
        ...formatPrivacyLines(privacy),
        '',
        '_Unsigned draft only — tap **Review Draft** below to verify and sign in the deterministic transaction builder._'
      ].join('\n'),
      tool: 'draft_send'
    }
  }

  // draft_consolidate
  const candidates = call.args.selected_outpoints
    ? selectableUtxos.filter((u) =>
        call.args.selected_outpoints?.includes(getUtxoOutpoint(u))
      )
    : filterUtxos(selectableUtxos, call.args.utxo_filter)
  if (candidates.length < 2) {
    return {
      markdown: `Need at least 2 UTXOs to consolidate on **${account.name}** (found ${candidates.length}).`,
      tool: 'draft_consolidate'
    }
  }
  const destination =
    call.args.destination ??
    account.addresses.find((a) => a.keychain === 'external')?.address
  if (!destination) {
    return {
      markdown: `No destination address available on **${account.name}** for consolidation.`,
      tool: 'draft_consolidate'
    }
  }
  const totalIn = candidates.reduce((sum, u) => sum + u.value, 0)
  const vbytes =
    TX_OVERHEAD_VBYTES +
    candidates.length * P2WPKH_INPUT_VBYTES +
    P2WPKH_OUTPUT_VBYTES
  const feeSats = Math.ceil(vbytes * call.args.fee_rate_sat_vb)
  const outputSats = totalIn - feeSats
  if (outputSats < DUST_THRESHOLD_SATS) {
    return {
      markdown: `Consolidation output (${outputSats} sats) would be below dust at ${call.args.fee_rate_sat_vb} sat/vB.`,
      tool: 'draft_consolidate'
    }
  }
  const privacy = auditAccountUtxoPrivacy(candidates)
  const draft: AgentDraftProposal = {
    accountId: account.id,
    accountName: account.name,
    amountSats: outputSats,
    changeSats: 0,
    estimatedFeeSats: feeSats,
    estimatedVbytes: vbytes,
    feeRateSatVb: call.args.fee_rate_sat_vb,
    kind: 'consolidate',
    label: call.args.label ?? 'Consolidation',
    privacy,
    rbf: true,
    recipient: destination,
    selectedUtxos: candidates
  }
  return {
    draft,
    markdown: [
      `**Unsigned Consolidation Draft — ${account.name}**`,
      `- Destination: \`${draft.recipient}\``,
      `- Inputs: ${draft.selectedUtxos.length} UTXO(s)`,
      `- Output: ${draft.amountSats.toLocaleString()} sats`,
      `- Estimated fee: ${draft.estimatedFeeSats.toLocaleString()} sats (${draft.feeRateSatVb} sat/vB, ~${draft.estimatedVbytes} vB)`,
      `- Privacy risk: **${privacy.riskLevel.toUpperCase()}**`,
      ...formatPrivacyLines(privacy),
      '',
      '_Unsigned draft only — tap **Review Draft** below to verify and sign in the deterministic transaction builder._'
    ].join('\n'),
    tool: 'draft_consolidate'
  }
}
