import { createHash } from 'node:crypto'

const MODEL_ID_RE = /^[a-z0-9][a-z0-9._-]{2,127}$/
const SEMVER_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/
const SHA256_RE = /^[0-9a-f]{64}$/
const HTTPS_URL_RE = /^https:\/\/.+/
const ISO_UTC_RE =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?Z$/

const QUANTIZATIONS = new Set(['Q4_K_M', 'Q8_0', 'IQ3_M', 'Q3_K_M', 'FP16'])
const CHAT_TEMPLATES = new Set([
  'chatml',
  'llama3',
  'gemma2',
  'phi4',
  'gguf-embedded'
])
const SIGNATURE_SCHEMES = new Set(['nostr-bip340', 'minisign', 'pgp'])

const ALLOWED_TOP_KEYS = new Set([
  'schema_version',
  'model_id',
  'display_name',
  'base_model',
  'protocol_version',
  'format',
  'quantization',
  'size_bytes',
  'sha256',
  'min_ram_gb',
  'recommended_ram_gb',
  'context_length',
  'chat_template',
  'gbnf_grammar',
  'urls',
  'released_at',
  'signature'
])

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function sortKeysDeep(value) {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep)
  }
  if (!isPlainObject(value)) {
    return value
  }
  const sorted = {}
  for (const key of Object.keys(value).toSorted()) {
    sorted[key] = sortKeysDeep(value[key])
  }
  return sorted
}

export function canonicalManifestPayload(manifest) {
  if (!isPlainObject(manifest)) {
    throw new TypeError('Manifest must be an object')
  }
  const { signature: _ignored, ...unsigned } = manifest
  return JSON.stringify(sortKeysDeep(unsigned))
}

export function hashManifestPayload(manifest) {
  return createHash('sha256')
    .update(canonicalManifestPayload(manifest))
    .digest('hex')
}

export function validateModelManifest(manifest) {
  const errors = []
  if (!isPlainObject(manifest)) {
    return { errors: ['Manifest must be an object'], ok: false }
  }

  for (const key of Object.keys(manifest)) {
    if (!ALLOWED_TOP_KEYS.has(key)) {
      errors.push(`Unknown manifest field: ${key}`)
    }
  }

  if (manifest.schema_version !== '1.0.0') {
    errors.push('schema_version must be "1.0.0"')
  }
  if (
    typeof manifest.model_id !== 'string' ||
    !MODEL_ID_RE.test(manifest.model_id)
  ) {
    errors.push('model_id must be a lowercase slug (3–128 chars)')
  }
  if (
    typeof manifest.protocol_version !== 'string' ||
    !SEMVER_RE.test(manifest.protocol_version)
  ) {
    errors.push('protocol_version must be a semver string')
  }
  if (manifest.format !== 'gguf') {
    errors.push('format must be "gguf"')
  }
  if (
    typeof manifest.quantization !== 'string' ||
    !QUANTIZATIONS.has(manifest.quantization)
  ) {
    errors.push('quantization must be one of Q4_K_M, Q8_0, IQ3_M, Q3_K_M, FP16')
  }
  if (
    typeof manifest.size_bytes !== 'number' ||
    !Number.isInteger(manifest.size_bytes) ||
    manifest.size_bytes < 1
  ) {
    errors.push('size_bytes must be a positive integer')
  }
  if (typeof manifest.sha256 !== 'string' || !SHA256_RE.test(manifest.sha256)) {
    errors.push('sha256 must be a 64-character lowercase hex string')
  }
  if (
    typeof manifest.min_ram_gb !== 'number' ||
    !Number.isFinite(manifest.min_ram_gb) ||
    manifest.min_ram_gb < 0.5 ||
    manifest.min_ram_gb > 128
  ) {
    errors.push('min_ram_gb must be a number between 0.5 and 128')
  }
  if (
    'recommended_ram_gb' in manifest &&
    (typeof manifest.recommended_ram_gb !== 'number' ||
      !Number.isFinite(manifest.recommended_ram_gb) ||
      manifest.recommended_ram_gb < manifest.min_ram_gb)
  ) {
    errors.push('recommended_ram_gb must be >= min_ram_gb')
  }
  if (
    typeof manifest.context_length !== 'number' ||
    !Number.isInteger(manifest.context_length) ||
    manifest.context_length < 512 ||
    manifest.context_length > 131_072
  ) {
    errors.push('context_length must be an integer between 512 and 131072')
  }
  if (
    typeof manifest.chat_template !== 'string' ||
    !CHAT_TEMPLATES.has(manifest.chat_template)
  ) {
    errors.push('chat_template must be a supported template identifier')
  }

  validateGrammarBlock(manifest.gbnf_grammar, errors)
  validateUrls(manifest.urls, errors)
  if (
    'released_at' in manifest &&
    (typeof manifest.released_at !== 'string' ||
      !ISO_UTC_RE.test(manifest.released_at))
  ) {
    errors.push('released_at must be an ISO-8601 UTC timestamp')
  }
  validateSignatureBlock(manifest.signature, errors)

  return { errors, ok: errors.length === 0 }
}

function validateGrammarBlock(grammar, errors) {
  if (!isPlainObject(grammar)) {
    errors.push('gbnf_grammar must be an object')
    return
  }
  if (typeof grammar.version !== 'string' || !SEMVER_RE.test(grammar.version)) {
    errors.push('gbnf_grammar.version must be a semver string')
  }
  if (typeof grammar.sha256 !== 'string' || !SHA256_RE.test(grammar.sha256)) {
    errors.push(
      'gbnf_grammar.sha256 must be a 64-character lowercase hex string'
    )
  }
}

function validateUrls(urls, errors) {
  if (!Array.isArray(urls) || urls.length === 0 || urls.length > 8) {
    errors.push('urls must be a non-empty array (1–8 HTTPS URLs)')
    return
  }
  for (let i = 0; i < urls.length; i += 1) {
    if (typeof urls[i] !== 'string' || !HTTPS_URL_RE.test(urls[i])) {
      errors.push(`urls[${i}] must be an https:// URL`)
    }
  }
}

function validateSignatureBlock(signature, errors) {
  if (!isPlainObject(signature)) {
    errors.push('signature must be an object')
    return
  }
  if (
    typeof signature.scheme !== 'string' ||
    !SIGNATURE_SCHEMES.has(signature.scheme)
  ) {
    errors.push('signature.scheme must be nostr-bip340, minisign, or pgp')
  }
  if (
    typeof signature.signer !== 'string' ||
    signature.signer.length < 16 ||
    signature.signer.length > 128
  ) {
    errors.push('signature.signer must be a pinned signer key (16–128 chars)')
  }
  if (
    typeof signature.sig !== 'string' ||
    signature.sig.length < 64 ||
    signature.sig.length > 1024
  ) {
    errors.push('signature.sig must be a signature string (64–1024 chars)')
  }
}

export function verifyArtifactDigest(manifest, actualSha256) {
  const normalized = String(actualSha256 || '')
    .trim()
    .toLowerCase()
  if (!SHA256_RE.test(normalized)) {
    return {
      expected: manifest?.sha256 ?? null,
      ok: false,
      reason: 'Actual SHA-256 digest is not a valid 64-char hex string'
    }
  }
  if (manifest?.sha256 !== normalized) {
    return {
      actual: normalized,
      expected: manifest?.sha256 ?? null,
      ok: false,
      reason: 'SHA-256 mismatch — aborting model load'
    }
  }
  return {
    actual: normalized,
    expected: manifest.sha256,
    ok: true,
    reason: null
  }
}
