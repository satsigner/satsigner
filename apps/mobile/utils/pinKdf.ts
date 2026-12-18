import {
  AUTH_MODE_KEY,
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
import {
  deriveWithBestProductionKdf,
  deriveWithConfig,
  getAvailableKdfs,
  getBestAvailableKdf,
  kdfConfigsEqual,
  LEGACY_KDF_CONFIG,
  markKdfUnavailable,
  parseKdf,
  safeEqualHex,
  serializeKdf
} from '@/utils/kdf'
import type { KdfConfig } from '@/utils/kdf'
import { isAuthMode } from '@/utils/pin'
import type { AuthMode } from '@/utils/pin'
import { setSessionPinDigest } from '@/utils/pinSession'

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

export type PinKdfConfig = KdfConfig

export {
  getBestAvailableKdf,
  kdfConfigsEqual,
  LEGACY_KDF_CONFIG,
  parseKdf,
  safeEqualHex,
  serializeKdf
}
export { PBKDF2_CONFIG, SCRYPT_CONFIG } from '@/utils/kdf'

export type PinMaterial = {
  authMode: AuthMode
  digest: string
  kdf: PinKdfConfig
  /** Undefined for a password: its length would only help a guesser. */
  length: number | undefined
  salt: string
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
  authMode?: AuthMode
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
    const validLength =
      typeof length === 'number' && Number.isInteger(length) && length > 0
        ? length
        : undefined
    const rawAuthMode = 'authMode' in parsed ? parsed.authMode : undefined
    const authMode = isAuthMode(rawAuthMode) ? rawAuthMode : undefined
    return {
      ...(authMode !== undefined && { authMode }),
      digest,
      kdf,
      ...(validLength !== undefined && { length: validLength })
    }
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
  if (commit.authMode !== undefined) {
    await setItem(AUTH_MODE_KEY, commit.authMode)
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

/** The stored PIN digest, counting an interrupted commit as applied. */
export async function getCommittedPinDigest(): Promise<string | null> {
  return (await getPendingPinKdfCommitDigest()) ?? getItem(PIN_KEY)
}

export function discardPendingPinKdfCommit(): Promise<void> {
  return deleteItem(PIN_KDF_COMMIT_KEY)
}

/**
 * Journals the digest, KDF, length and auth mode together, so a crash cannot
 * leave the unlock screen asking for a mode or length the stored digest does
 * not match.
 */
async function persistPinDigestAndKdf(
  digest: string,
  config: PinKdfConfig,
  length?: number,
  authMode?: AuthMode
): Promise<void> {
  const payload = JSON.stringify({
    authMode,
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
  if (authMode !== undefined) {
    await setItem(AUTH_MODE_KEY, authMode)
  }
  await deleteItem(PIN_KDF_COMMIT_KEY)
}

export function derivePinDigest(
  pin: string,
  salt: string,
  config: PinKdfConfig
): Promise<string> {
  return deriveWithConfig(pin, salt, config)
}

/**
 * Derives new PIN/password material without writing it. Reuses the existing
 * salt so a credential change does not invalidate a duress digest bound to the
 * same salt.
 */
export async function preparePinMaterial(
  pin: string,
  authMode: AuthMode = 'pin'
): Promise<PinMaterial> {
  const existingSalt = await getItem(SALT_KEY)
  const salt = existingSalt ?? (await generateSalt())
  const { digest, kdf } = await deriveWithBestProductionKdf(pin, salt)
  const length = authMode === 'pin' ? pin.length : undefined
  return { authMode, digest, kdf, length, salt }
}

/**
 * Commits PIN/password material after secrets have been re-encrypted to
 * `digest`, and makes `digest` this session's AES key so new secrets use the
 * new credential too.
 */
export async function commitPinMaterial(material: PinMaterial): Promise<void> {
  await setItem(SALT_KEY, material.salt)
  await persistPinDigestAndKdf(
    material.digest,
    material.kdf,
    material.length,
    material.authMode
  )
  setSessionPinDigest(material.digest)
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
  for (const config of getAvailableKdfs()) {
    const upgradedDigest = await deriveCandidateDigest(pin, salt, config)
    if (!upgradedDigest || safeEqualHex(upgradedDigest, activeDigest)) {
      continue
    }
    if (await pinDigestOpensSecret(upgradedDigest, probe)) {
      // A digest the keychain does not hold must not become the session key:
      // every later PIN check would reject the right PIN against it.
      await persistPinDigestAndKdf(upgradedDigest, config)
      return upgradedDigest
    }
  }
  return activeDigest
}
