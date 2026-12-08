import { ACCOUNT_PASSWORD_SALT_BYTES } from '@/config/auth'
import { UnlockedSecretSchema } from '@/types/models/Account'
import type {
  Key,
  LockedSecretEnvelope,
  Secret,
  UnlockedSecret
} from '@/types/models/Account'
import { normalizeAccountPassword } from '@/utils/accountPasswordRules'
import { aesGcmDecrypt, aesGcmEncrypt, randomKey } from '@/utils/crypto'
import {
  deriveWithBestProductionKdf,
  deriveWithConfig,
  parseKdf,
  serializeKdf
} from '@/utils/kdf'

const ENVELOPE_VERSION = 1

type PasswordKey = { key: string; kdf: string; salt: string }

function hasPrivateMaterial(secret: UnlockedSecret): boolean {
  return (
    secret.mnemonic !== undefined ||
    secret.passphrase !== undefined ||
    secret.privateKey !== undefined
  )
}

/** A fresh salt and the strongest available KDF, once per password set. */
async function derivePasswordKey(password: string): Promise<PasswordKey> {
  const salt = await randomKey(ACCOUNT_PASSWORD_SALT_BYTES)
  const { digest, kdf } = await deriveWithBestProductionKdf(
    normalizeAccountPassword(password),
    salt
  )
  return { kdf: serializeKdf(kdf), key: digest, salt }
}

/** Re-derives the key an envelope was sealed with. */
function deriveEnvelopeKey(
  envelope: LockedSecretEnvelope,
  password: string
): Promise<string> {
  const kdf = parseKdf(envelope.kdf)
  if (!kdf) {
    throw new Error('Unsupported account password KDF')
  }
  return deriveWithConfig(
    normalizeAccountPassword(password),
    envelope.salt,
    kdf
  )
}

/** Re-derives the full PasswordKey (including kdf/salt) for re-sealing updates. */
async function derivePasswordKeyFromEnvelope(
  envelope: LockedSecretEnvelope,
  password: string
): Promise<PasswordKey> {
  const key = await deriveEnvelopeKey(envelope, password)
  return { kdf: envelope.kdf, key, salt: envelope.salt }
}

function sealEnvelope(
  plaintext: string,
  passwordKey: PasswordKey
): LockedSecretEnvelope {
  const { cipher, iv, tag } = aesGcmEncrypt(plaintext, passwordKey.key)
  return {
    cipher,
    iv,
    kdf: passwordKey.kdf,
    salt: passwordKey.salt,
    tag,
    v: ENVELOPE_VERSION
  }
}

function openEnvelopeString(
  envelope: LockedSecretEnvelope,
  key: string
): string | null {
  try {
    return aesGcmDecrypt(envelope, key)
  } catch {
    return null
  }
}

/**
 * Seals the whole key secret (xpub, descriptors, fingerprint, mnemonic, WIF)
 * inside an authenticated envelope. Nothing is left readable with PIN alone.
 */
function sealSecret(secret: UnlockedSecret, passwordKey: PasswordKey): Secret {
  return {
    locked: sealEnvelope(
      JSON.stringify(UnlockedSecretSchema.parse(secret)),
      passwordKey
    )
  }
}

/**
 * The original secret, or null when the key is wrong. GCM authenticates the
 * envelope, so a wrong password can never yield a wrong seed.
 */
function openEnvelope(
  envelope: LockedSecretEnvelope,
  key: string
): UnlockedSecret | null {
  const plaintext = openEnvelopeString(envelope, key)
  if (plaintext === null) {
    return null
  }
  try {
    return UnlockedSecretSchema.parse(JSON.parse(plaintext))
  } catch {
    return null
  }
}

function isSecretLocked(secret: Key['secret']): boolean {
  return typeof secret === 'object' && secret.locked !== undefined
}

function getLockedEnvelope(
  secret: Key['secret']
): LockedSecretEnvelope | undefined {
  return typeof secret === 'object' ? secret.locked : undefined
}

export {
  deriveEnvelopeKey,
  derivePasswordKey,
  derivePasswordKeyFromEnvelope,
  getLockedEnvelope,
  hasPrivateMaterial,
  isSecretLocked,
  openEnvelope,
  openEnvelopeString,
  type PasswordKey,
  sealEnvelope,
  sealSecret
}
