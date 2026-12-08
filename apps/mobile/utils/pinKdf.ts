import QuickCrypto from 'react-native-quick-crypto'

import {
  DURESS_KDF_KEY,
  PIN_KDF_COMMIT_KEY,
  PIN_KDF_KEY,
  PIN_KEY,
  PIN_LENGTH_KEY,
  SALT_KEY,
  SALT_KEY_DURESS
} from '@/config/auth'
import { deleteItem, getItem, setItem } from '@/storage/encrypted'
import type { EncryptedKeySecret } from '@/types/models/Account'
import { generateSalt } from '@/utils/crypto'
import { pinDigestOpensSecret } from '@/utils/decryption'
import { setSessionPinDigest } from '@/utils/pinSession'

/* oxlint-disable promise/prefer-await-to-callbacks -- QuickCrypto KDF APIs are callback-only */

/**
 * PIN key derivation.
 *
 * The stored PIN digest doubles as the AES-256 key for every key secret in
 * the app, so its cost directly bounds offline brute-force difficulty if the
 * device keystore is ever extracted. New digests use OWASP interactive
 * Argon2id when the native module is available, falling back to scrypt and
 * then to PBKDF2 with 600k iterations. The configuration used for each digest
 * is persisted next to it so verification stays possible across upgrades and
 * migrations are explicit.
 */

export type PinKdfConfig =
  | {
      memoryKiB: number
      name: 'argon2id'
      parallelism: number
      passes: number
    }
  | { n: number; name: 'scrypt'; p: number; r: number }
  | { iterations: number; name: 'pbkdf2' }

export type PinMaterial = {
  digest: string
  kdf: PinKdfConfig
  length: number
  salt: string
}

const DIGEST_BYTES = 32

// OWASP interactive Argon2id (m=19 MiB, t=2, p=1). RFC 9106 first-choice
// (64 MiB, t=3, p=4) is a backend hash; on phones it stalls unlock for
// tens of seconds with no error. Verify still uses whatever config is stored.
const ARGON2ID_CONFIG: PinKdfConfig = {
  memoryKiB: 19_456,
  name: 'argon2id',
  parallelism: 1,
  passes: 2
}

// scrypt N=2^15, r=8, p=1 (~32 MiB) — memory-hard fallback.
export const SCRYPT_CONFIG = { n: 32_768, name: 'scrypt', p: 1, r: 8 } as const

// Cheap availability probes — never run production cost just to see if
// the native API exists.
const ARGON2_PROBE_MEMORY_KIB = 8
const SCRYPT_PROBE_N = 16

// OpenSSL's default maxmem is 32 MiB; N=2^15/r=8 needs ~33.6 MiB.
const SCRYPT_MAXMEM_BYTES = 64 * 1024 * 1024

// OWASP minimum for PBKDF2-HMAC-SHA256.
export const PBKDF2_CONFIG: PinKdfConfig = {
  iterations: 600_000,
  name: 'pbkdf2'
}

// Digests written before KDF configs were tracked.
export const LEGACY_KDF_CONFIG: PinKdfConfig = {
  iterations: 10_000,
  name: 'pbkdf2'
}

const PREFERENCE_ORDER: PinKdfConfig[] = [
  ARGON2ID_CONFIG,
  SCRYPT_CONFIG,
  PBKDF2_CONFIG
]

function digestToHex(result: ArrayBufferView): string {
  return Buffer.from(
    new Uint8Array(result.buffer, result.byteOffset, result.byteLength)
  ).toString('hex')
}

function isValidKdfOutput(
  result: ArrayBufferView | null | undefined
): result is ArrayBufferView {
  return (
    Boolean(result) &&
    ArrayBuffer.isView(result) &&
    result.byteLength === DIGEST_BYTES
  )
}

function deriveWithConfig(
  pin: string,
  salt: string,
  config: PinKdfConfig
): Promise<string> {
  switch (config.name) {
    case 'argon2id': {
      const params = {
        memory: config.memoryKiB,
        message: pin,
        nonce: salt,
        parallelism: config.parallelism,
        passes: config.passes,
        tagLength: DIGEST_BYTES
      }
      return new Promise((resolve, reject) => {
        QuickCrypto.argon2('argon2id', params, (err, result) => {
          if (err) {
            reject(err)
            return
          }
          if (!isValidKdfOutput(result)) {
            reject(new Error('KDF returned invalid result'))
            return
          }
          resolve(digestToHex(result))
        })
      })
    }
    case 'scrypt': {
      const options = {
        N: config.n,
        maxmem: SCRYPT_MAXMEM_BYTES,
        p: config.p,
        r: config.r
      }
      return new Promise((resolve, reject) => {
        QuickCrypto.scrypt(
          pin,
          salt,
          DIGEST_BYTES,
          options,
          (err, derivedKey) => {
            if (err) {
              reject(err)
              return
            }
            if (!isValidKdfOutput(derivedKey)) {
              reject(new Error('KDF returned no result'))
              return
            }
            resolve(digestToHex(derivedKey))
          }
        )
      })
    }
    case 'pbkdf2': {
      return new Promise((resolve, reject) => {
        QuickCrypto.pbkdf2(
          pin,
          salt,
          config.iterations,
          DIGEST_BYTES,
          'sha256',
          (err, derivedKey) => {
            if (err) {
              reject(err)
              return
            }
            if (!isValidKdfOutput(derivedKey)) {
              reject(new Error('KDF returned no result'))
              return
            }
            resolve(digestToHex(derivedKey))
          }
        )
      })
    }
    default: {
      const _exhaustive: never = config
      throw new Error(`Unsupported KDF: ${JSON.stringify(_exhaustive)}`)
    }
  }
}

const availabilityCache = new Map<string, boolean>()

function markKdfUnavailable(config: PinKdfConfig) {
  availabilityCache.set(config.name, false)
}

function isKdfAvailable(config: PinKdfConfig): boolean {
  const cached = availabilityCache.get(config.name)
  if (cached !== undefined) {
    return cached
  }
  try {
    switch (config.name) {
      case 'argon2id': {
        QuickCrypto.argon2Sync('argon2id', {
          memory: ARGON2_PROBE_MEMORY_KIB,
          message: 'probe',
          nonce: '0123456789abcdef',
          parallelism: 1,
          passes: 1,
          tagLength: DIGEST_BYTES
        })
        break
      }
      case 'scrypt': {
        QuickCrypto.scryptSync('probe', '0123456789abcdef', DIGEST_BYTES, {
          N: SCRYPT_PROBE_N,
          maxmem: SCRYPT_MAXMEM_BYTES,
          p: SCRYPT_CONFIG.p,
          r: SCRYPT_CONFIG.r
        })
        break
      }
      case 'pbkdf2': {
        QuickCrypto.pbkdf2Sync('probe', '0123456789abcdef', 1, 1, 'sha256')
        break
      }
      default: {
        const _exhaustive: never = config
        throw new Error(`Unsupported KDF: ${JSON.stringify(_exhaustive)}`)
      }
    }
    availabilityCache.set(config.name, true)
    return true
  } catch {
    availabilityCache.set(config.name, false)
    return false
  }
}

/** Strongest KDF usable in this environment. Cheap probes only — not production cost. */
export function getBestAvailableKdf(): PinKdfConfig {
  for (const config of PREFERENCE_ORDER) {
    if (isKdfAvailable(config)) {
      return config
    }
  }
  // pbkdf2 has shipped in every supported runtime; unreachable in practice.
  return PBKDF2_CONFIG
}

/**
 * Derive with production Argon2id/scrypt params. If that cost fails, mark the
 * KDF unusable and try the next one. Cheap probes stay off this path.
 */
async function deriveWithBestProductionKdf(
  pin: string,
  salt: string
): Promise<{ digest: string; kdf: PinKdfConfig }> {
  for (const config of PREFERENCE_ORDER) {
    if (!isKdfAvailable(config)) {
      continue
    }
    try {
      const digest = await deriveWithConfig(pin, salt, config)
      return { digest, kdf: config }
    } catch {
      markKdfUnavailable(config)
    }
  }
  throw new Error('No usable PIN KDF')
}

export function serializeKdf(config: PinKdfConfig): string {
  switch (config.name) {
    case 'argon2id': {
      return `argon2id:m=${config.memoryKiB},t=${config.passes},p=${config.parallelism}`
    }
    case 'scrypt': {
      return `scrypt:N=${config.n},r=${config.r},p=${config.p}`
    }
    case 'pbkdf2': {
      return `pbkdf2:i=${config.iterations}`
    }
    default: {
      const _exhaustive: never = config
      throw new Error(`Unsupported KDF: ${JSON.stringify(_exhaustive)}`)
    }
  }
}

export function parseKdf(serialized: string): PinKdfConfig | null {
  const argon2 = serialized.match(/^argon2id:m=(\d+),t=(\d+),p=(\d+)$/)
  if (argon2) {
    return {
      memoryKiB: Number(argon2[1]),
      name: 'argon2id',
      parallelism: Number(argon2[3]),
      passes: Number(argon2[2])
    }
  }
  const scrypt = serialized.match(/^scrypt:N=(\d+),r=(\d+),p=(\d+)$/)
  if (scrypt) {
    return {
      n: Number(scrypt[1]),
      name: 'scrypt',
      p: Number(scrypt[3]),
      r: Number(scrypt[2])
    }
  }
  const pbkdf2 = serialized.match(/^pbkdf2:i=(\d+)$/)
  if (pbkdf2) {
    return { iterations: Number(pbkdf2[1]), name: 'pbkdf2' }
  }
  return null
}

/** Stored KDF config; digests written before configs were tracked are legacy. */
export async function getStoredKdfConfig(
  key: string = PIN_KDF_KEY
): Promise<PinKdfConfig> {
  if (key === PIN_KDF_KEY) {
    await applyPendingPinKdfCommit()
  }
  const stored = await getItem(key)
  if (stored) {
    const parsed = parseKdf(stored)
    if (parsed) {
      return parsed
    }
  }
  return LEGACY_KDF_CONFIG
}

export async function storeKdfConfig(
  config: PinKdfConfig,
  key: string = PIN_KDF_KEY
): Promise<void> {
  await setItem(key, serializeKdf(config))
}

type PinKdfCommit = {
  digest: string
  kdf: string
  length?: number
}

function parsePinKdfCommit(raw: string): PinKdfCommit | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') {
      return null
    }
    const digest = 'digest' in parsed ? parsed.digest : undefined
    const kdf = 'kdf' in parsed ? parsed.kdf : undefined
    if (typeof digest !== 'string' || typeof kdf !== 'string') {
      return null
    }
    if (!parseKdf(kdf) || digest.length === 0) {
      return null
    }
    const length = 'length' in parsed ? parsed.length : undefined
    if (typeof length === 'number' && Number.isInteger(length) && length > 0) {
      return { digest, kdf, length }
    }
    return { digest, kdf }
  } catch {
    return null
  }
}

/** Finish a digest/KDF write that was interrupted after the journal was stored. */
export async function applyPendingPinKdfCommit(): Promise<void> {
  const raw = await getItem(PIN_KDF_COMMIT_KEY)
  if (!raw) {
    return
  }
  const commit = parsePinKdfCommit(raw)
  if (!commit) {
    await deleteItem(PIN_KDF_COMMIT_KEY)
    return
  }
  await setItem(PIN_KEY, commit.digest)
  await setItem(PIN_KDF_KEY, commit.kdf)
  if (commit.length !== undefined) {
    await setItem(PIN_LENGTH_KEY, String(commit.length))
  }
  await deleteItem(PIN_KDF_COMMIT_KEY)
}

/** The digest an interrupted commit will apply on the next PIN check. */
export async function getPendingPinKdfCommitDigest(): Promise<
  string | undefined
> {
  const raw = await getItem(PIN_KDF_COMMIT_KEY)
  if (!raw) {
    return undefined
  }
  return parsePinKdfCommit(raw)?.digest
}

export function discardPendingPinKdfCommit(): Promise<void> {
  return deleteItem(PIN_KDF_COMMIT_KEY)
}

/**
 * Journals the digest, KDF and (on a PIN change) length together, so a crash
 * cannot leave the pad asking for a length the stored digest does not match.
 */
async function persistPinDigestAndKdf(
  digest: string,
  config: PinKdfConfig,
  length?: number
): Promise<void> {
  const payload = JSON.stringify({
    digest,
    kdf: serializeKdf(config),
    length
  })
  await setItem(PIN_KDF_COMMIT_KEY, payload)
  await setItem(PIN_KEY, digest)
  await storeKdfConfig(config)
  if (length !== undefined) {
    await setItem(PIN_LENGTH_KEY, String(length))
  }
  await deleteItem(PIN_KDF_COMMIT_KEY)
}

export function kdfConfigsEqual(a: PinKdfConfig, b: PinKdfConfig): boolean {
  return serializeKdf(a) === serializeKdf(b)
}

export function derivePinDigest(
  pin: string,
  salt: string,
  config: PinKdfConfig
): Promise<string> {
  return deriveWithConfig(pin, salt, config)
}

/**
 * Derives new PIN material without writing it. Reuses the existing salt so a
 * PIN change does not invalidate a duress digest bound to the same salt.
 */
export async function preparePinMaterial(pin: string): Promise<PinMaterial> {
  const existingSalt = await getItem(SALT_KEY)
  const salt = existingSalt ?? (await generateSalt())
  const { digest, kdf } = await deriveWithBestProductionKdf(pin, salt)
  return { digest, kdf, length: pin.length, salt }
}

/**
 * Commits PIN material after secrets have been re-encrypted to `digest`, and
 * makes `digest` this session's AES key so new secrets use the new PIN too.
 */
export async function commitPinMaterial(material: PinMaterial): Promise<void> {
  await setItem(SALT_KEY, material.salt)
  await persistPinDigestAndKdf(material.digest, material.kdf, material.length)
  setSessionPinDigest(material.digest)
}

/** Timing-safe equality for hex digests of arbitrary length. */
export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) {
    return false
  }
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    // oxlint-disable-next-line unicorn/prefer-code-point -- compares UTF-16 code units
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

/**
 * Verifies a candidate against the stored duress digest. Current installs
 * share SALT_KEY with the main PIN; pre-upgrade duress digests used
 * SALT_KEY_DURESS and the legacy PBKDF2 config.
 */
export async function pinMatchesDuressDigest(
  pin: string,
  storedDuressDigest: string
): Promise<boolean> {
  const duressKdf = await getStoredKdfConfig(DURESS_KDF_KEY)
  const sharedSalt = await getItem(SALT_KEY)
  if (sharedSalt) {
    const digest = await derivePinDigest(pin, sharedSalt, duressKdf)
    if (safeEqualHex(digest, storedDuressDigest)) {
      return true
    }
  }

  const legacySalt = await getItem(SALT_KEY_DURESS)
  if (!legacySalt) {
    return false
  }
  const legacyDigest = await derivePinDigest(pin, legacySalt, LEGACY_KDF_CONFIG)
  return safeEqualHex(legacyDigest, storedDuressDigest)
}

/**
 * Re-derive the stored PIN digest under the current best KDF and re-encrypt
 * all key secrets to it. The duress PIN digest is intentionally untouched:
 * it is a hash of an unknown plaintext, so it keeps verifying under its
 * stored (possibly legacy) config until the user re-sets it.
 *
 * Write order narrows the failure window: secrets are re-encrypted first and
 * the digest/config swap happens last, so an interrupted migration is
 * recoverable on the next unlock (verification still uses the old config).
 * Returns the new digest when a migration ran, or null when already current.
 */
export async function migratePinKdfIfNeeded(
  pin: string,
  salt: string,
  storedDigest: string,
  reEncryptSecrets: (oldDigest: string, newDigest: string) => Promise<void>
): Promise<string | null> {
  const storedConfig = await getStoredKdfConfig()
  const preferred = getBestAvailableKdf()
  if (kdfConfigsEqual(storedConfig, preferred)) {
    return null
  }

  const oldDigest = await derivePinDigest(pin, salt, storedConfig)
  if (!safeEqualHex(oldDigest, storedDigest)) {
    // The caller verifies the PIN before migrating; this is defense in depth.
    return null
  }

  const { digest: newDigest, kdf: currentConfig } =
    await deriveWithBestProductionKdf(pin, salt)
  if (kdfConfigsEqual(storedConfig, currentConfig)) {
    return null
  }

  await reEncryptSecrets(oldDigest, newDigest)
  await persistPinDigestAndKdf(newDigest, currentConfig)
  return newDigest
}

async function deriveCandidateDigest(
  pin: string,
  salt: string,
  config: PinKdfConfig
): Promise<string | null> {
  try {
    return await derivePinDigest(pin, salt, config)
  } catch {
    markKdfUnavailable(config)
    return null
  }
}

/**
 * If a previous KDF upgrade re-encrypted secrets and then crashed before
 * swapping PIN_KEY, storedDigest no longer opens them. Probe the upgraded
 * digest and, when it works, commit it so this session can decrypt.
 */
export async function recoverWorkingPinDigest(
  pin: string,
  salt: string,
  storedDigest: string,
  probe: EncryptedKeySecret | null
): Promise<string> {
  await applyPendingPinKdfCommit().catch(() => undefined)
  const activeDigest =
    (await getItem(PIN_KEY).catch(() => null)) ?? storedDigest
  if (!probe) {
    return activeDigest
  }
  if (await pinDigestOpensSecret(activeDigest, probe)) {
    return activeDigest
  }
  for (const config of PREFERENCE_ORDER) {
    if (!isKdfAvailable(config)) {
      continue
    }
    const upgradedDigest = await deriveCandidateDigest(pin, salt, config)
    if (!upgradedDigest || safeEqualHex(upgradedDigest, activeDigest)) {
      continue
    }
    if (await pinDigestOpensSecret(upgradedDigest, probe)) {
      await persistPinDigestAndKdf(upgradedDigest, config).catch(
        () => undefined
      )
      return upgradedDigest
    }
  }
  return activeDigest
}
