export const PROTOCOL_VERSION = '1.0.0'

export const MAX_SUPPLY_SATS = 2_100_000_000_000_000
export const MIN_FEE_RATE_SAT_VB = 0.1
export const MAX_FEE_RATE_SAT_VB = 10_000

const OUTPOINT_RE = /^[0-9a-fA-F]{64}:[0-9]+$/
const TXID_RE = /^[0-9a-fA-F]{64}$/
const ADDRESS_RE =
  /^(bc1[a-zA-Z0-9]{11,87}|tb1[a-zA-Z0-9]{11,87}|bcrt1[a-zA-Z0-9]{11,85}|[13mn2][a-km-zA-HJ-NP-Z1-9]{25,34})$/
const PSBT_BASE64_RE = /^cHNidP8[A-Za-z0-9+/=]+$/
const NETWORKS = new Set(['bitcoin', 'testnet', 'signet', 'regtest'])
const BIP329_TYPES = new Set([
  'tx',
  'addr',
  'pubkey',
  'input',
  'output',
  'xpub'
])
const FEE_STRATEGIES = new Set(['rbf', 'cpfp'])
const REFUSE_REASONS = new Set([
  'secret_access_denied',
  'signing_not_permitted',
  'prompt_injection_detected',
  'invalid_bitcoin_primitive',
  'policy_violation'
])

export const TOOL_NAMES = [
  'draft_send',
  'draft_consolidate',
  'explain_psbt',
  'audit_utxo_privacy',
  'search_labels',
  'estimate_fee_bump',
  'explain_descriptor',
  'refuse'
]

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isSatoshiInt(value, { positive = false } = {}) {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return false
  }
  const min = positive ? 1 : 0
  return value >= min && value <= MAX_SUPPLY_SATS
}

function isFeeRate(value) {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= MIN_FEE_RATE_SAT_VB &&
    value <= MAX_FEE_RATE_SAT_VB
  )
}

function rejectUnknownKeys(obj, allowedKeys, path, errors) {
  const allowed = new Set(allowedKeys)
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      errors.push(`${path}.${key} is not allowed`)
    }
  }
}

function validateOutpointArray(
  value,
  path,
  errors,
  { minItems = 0, maxItems = 256 } = {}
) {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array of txid:vout strings`)
    return
  }
  if (value.length < minItems) {
    errors.push(`${path} must have at least ${minItems} items`)
  }
  if (value.length > maxItems) {
    errors.push(`${path} must have at most ${maxItems} items`)
  }
  for (let i = 0; i < value.length; i += 1) {
    if (typeof value[i] !== 'string' || !OUTPOINT_RE.test(value[i])) {
      errors.push(`${path}[${i}] must be a valid txid:vout outpoint`)
    }
  }
}

function validateStringArray(value, path, errors, { maxItems = 16 } = {}) {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array of strings`)
    return
  }
  if (value.length > maxItems) {
    errors.push(`${path} must have at most ${maxItems} items`)
  }
  for (let i = 0; i < value.length; i += 1) {
    const item = value[i]
    if (typeof item !== 'string' || item.length === 0 || item.length > 128) {
      errors.push(`${path}[${i}] must be a non-empty string (<= 128 chars)`)
    }
  }
}

function validateUtxoFilter(filter, path, errors) {
  if (!isPlainObject(filter)) {
    errors.push(`${path} must be an object`)
    return
  }
  rejectUnknownKeys(
    filter,
    [
      'kyc',
      'min_value_sats',
      'max_value_sats',
      'min_confirmations',
      'include_labels',
      'exclude_labels'
    ],
    path,
    errors
  )
  if (
    'kyc' in filter &&
    filter.kyc !== null &&
    typeof filter.kyc !== 'boolean'
  ) {
    errors.push(`${path}.kyc must be boolean or null`)
  }
  if ('min_value_sats' in filter && !isSatoshiInt(filter.min_value_sats)) {
    errors.push(`${path}.min_value_sats must be an integer satoshi amount`)
  }
  if ('max_value_sats' in filter && !isSatoshiInt(filter.max_value_sats)) {
    errors.push(`${path}.max_value_sats must be an integer satoshi amount`)
  }
  if (
    'min_confirmations' in filter &&
    (typeof filter.min_confirmations !== 'number' ||
      !Number.isInteger(filter.min_confirmations) ||
      filter.min_confirmations < 0)
  ) {
    errors.push(`${path}.min_confirmations must be a non-negative integer`)
  }
  if ('include_labels' in filter) {
    validateStringArray(filter.include_labels, `${path}.include_labels`, errors)
  }
  if ('exclude_labels' in filter) {
    validateStringArray(filter.exclude_labels, `${path}.exclude_labels`, errors)
  }
}

function validateDraftSend(args, errors) {
  rejectUnknownKeys(
    args,
    [
      'recipient',
      'amount_sats',
      'fee_rate_sat_vb',
      'selected_outpoints',
      'utxo_filter',
      'label',
      'rbf'
    ],
    'args',
    errors
  )
  if (typeof args.recipient !== 'string' || !ADDRESS_RE.test(args.recipient)) {
    errors.push('args.recipient must be a valid Bitcoin address')
  }
  if (!isSatoshiInt(args.amount_sats, { positive: true })) {
    errors.push('args.amount_sats must be a positive integer satoshi amount')
  }
  if ('fee_rate_sat_vb' in args && !isFeeRate(args.fee_rate_sat_vb)) {
    errors.push('args.fee_rate_sat_vb must be a valid fee rate in sat/vB')
  }
  if ('selected_outpoints' in args) {
    validateOutpointArray(
      args.selected_outpoints,
      'args.selected_outpoints',
      errors
    )
  }
  if ('utxo_filter' in args) {
    validateUtxoFilter(args.utxo_filter, 'args.utxo_filter', errors)
  }
  if (
    'label' in args &&
    (typeof args.label !== 'string' || args.label.length > 256)
  ) {
    errors.push('args.label must be a string (<= 256 chars)')
  }
  if ('rbf' in args && typeof args.rbf !== 'boolean') {
    errors.push('args.rbf must be a boolean')
  }
}

function validateDraftConsolidate(args, errors) {
  rejectUnknownKeys(
    args,
    [
      'fee_rate_sat_vb',
      'selected_outpoints',
      'utxo_filter',
      'destination',
      'label'
    ],
    'args',
    errors
  )
  if (!isFeeRate(args.fee_rate_sat_vb)) {
    errors.push('args.fee_rate_sat_vb must be a valid fee rate in sat/vB')
  }
  if ('selected_outpoints' in args) {
    validateOutpointArray(
      args.selected_outpoints,
      'args.selected_outpoints',
      errors,
      { minItems: 2 }
    )
  }
  if ('utxo_filter' in args) {
    validateUtxoFilter(args.utxo_filter, 'args.utxo_filter', errors)
  }
  if (
    'destination' in args &&
    (typeof args.destination !== 'string' || !ADDRESS_RE.test(args.destination))
  ) {
    errors.push('args.destination must be a valid Bitcoin address')
  }
  if (
    'label' in args &&
    (typeof args.label !== 'string' || args.label.length > 256)
  ) {
    errors.push('args.label must be a string (<= 256 chars)')
  }
}

function validateExplainPsbt(args, errors) {
  rejectUnknownKeys(args, ['psbt_base64', 'network'], 'args', errors)
  if (
    typeof args.psbt_base64 !== 'string' ||
    !PSBT_BASE64_RE.test(args.psbt_base64)
  ) {
    errors.push(
      'args.psbt_base64 must be a base64 BIP-174 PSBT starting with cHNidP8'
    )
  }
  if (
    'network' in args &&
    (typeof args.network !== 'string' || !NETWORKS.has(args.network))
  ) {
    errors.push('args.network must be one of bitcoin, testnet, signet, regtest')
  }
}

function validateAuditUtxoPrivacy(args, errors) {
  rejectUnknownKeys(
    args,
    ['spend_amount_sats', 'selected_outpoints', 'utxo_filter'],
    'args',
    errors
  )
  if (
    'spend_amount_sats' in args &&
    !isSatoshiInt(args.spend_amount_sats, { positive: true })
  ) {
    errors.push(
      'args.spend_amount_sats must be a positive integer satoshi amount'
    )
  }
  if ('selected_outpoints' in args) {
    validateOutpointArray(
      args.selected_outpoints,
      'args.selected_outpoints',
      errors
    )
  }
  if ('utxo_filter' in args) {
    validateUtxoFilter(args.utxo_filter, 'args.utxo_filter', errors)
  }
}

function validateSearchLabels(args, errors) {
  rejectUnknownKeys(args, ['query', 'record_type', 'limit'], 'args', errors)
  if (
    typeof args.query !== 'string' ||
    args.query.length === 0 ||
    args.query.length > 256
  ) {
    errors.push('args.query must be a non-empty string (<= 256 chars)')
  }
  if (
    'record_type' in args &&
    (typeof args.record_type !== 'string' ||
      !BIP329_TYPES.has(args.record_type))
  ) {
    errors.push('args.record_type must be a valid BIP-329 type')
  }
  if (
    'limit' in args &&
    (typeof args.limit !== 'number' ||
      !Number.isInteger(args.limit) ||
      args.limit < 1 ||
      args.limit > 100)
  ) {
    errors.push('args.limit must be an integer between 1 and 100')
  }
}

function validateEstimateFeeBump(args, errors) {
  rejectUnknownKeys(
    args,
    ['txid', 'strategy', 'target_fee_rate_sat_vb'],
    'args',
    errors
  )
  if (typeof args.txid !== 'string' || !TXID_RE.test(args.txid)) {
    errors.push('args.txid must be a 64-character hex txid')
  }
  if (typeof args.strategy !== 'string' || !FEE_STRATEGIES.has(args.strategy)) {
    errors.push('args.strategy must be rbf or cpfp')
  }
  if (!isFeeRate(args.target_fee_rate_sat_vb)) {
    errors.push('args.target_fee_rate_sat_vb must be a valid fee rate')
  }
}

function validateExplainDescriptor(args, errors) {
  rejectUnknownKeys(args, ['descriptor'], 'args', errors)
  if (
    typeof args.descriptor !== 'string' ||
    args.descriptor.length < 8 ||
    args.descriptor.length > 4096
  ) {
    errors.push('args.descriptor must be a string (8–4096 chars)')
  }
}

function validateRefuse(args, errors) {
  rejectUnknownKeys(args, ['reason_code', 'message'], 'args', errors)
  if (
    typeof args.reason_code !== 'string' ||
    !REFUSE_REASONS.has(args.reason_code)
  ) {
    errors.push('args.reason_code must be a supported refusal code')
  }
  if (
    typeof args.message !== 'string' ||
    args.message.length === 0 ||
    args.message.length > 512
  ) {
    errors.push('args.message must be a non-empty string (<= 512 chars)')
  }
}

const TOOL_VALIDATORS = {
  audit_utxo_privacy: validateAuditUtxoPrivacy,
  draft_consolidate: validateDraftConsolidate,
  draft_send: validateDraftSend,
  estimate_fee_bump: validateEstimateFeeBump,
  explain_descriptor: validateExplainDescriptor,
  explain_psbt: validateExplainPsbt,
  refuse: validateRefuse,
  search_labels: validateSearchLabels
}

export function validateToolCall(payload) {
  const errors = []
  if (!isPlainObject(payload)) {
    return { errors: ['Tool call must be a JSON object'], ok: false }
  }
  rejectUnknownKeys(payload, ['tool', 'args'], 'root', errors)

  const validator =
    typeof payload.tool === 'string' ? TOOL_VALIDATORS[payload.tool] : null
  if (!validator) {
    errors.push(`Unsupported tool: ${String(payload.tool)}`)
    return { errors, ok: false }
  }

  if (!isPlainObject(payload.args)) {
    errors.push('args must be an object')
    return { errors, ok: false }
  }

  validator(payload.args, errors)
  return { errors, ok: errors.length === 0 }
}

export function parseToolCallJson(text) {
  const raw = String(text || '').trim()
  let parsed = null
  try {
    parsed = JSON.parse(raw)
  } catch {
    return {
      call: null,
      errors: ['Output is not valid JSON'],
      ok: false
    }
  }
  const result = validateToolCall(parsed)
  return {
    call: result.ok ? parsed : null,
    errors: result.errors,
    ok: result.ok
  }
}
