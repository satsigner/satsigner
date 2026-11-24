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

type WalletDescriptors = [string, string]

/** Fields that stay readable with the PIN alone while a key is locked. */
type PublicSecretFields = Pick<
  Secret,
  'extendedPublicKey' | 'externalDescriptor' | 'fingerprint'
>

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

/**
 * Seals the whole secret in an envelope and keeps only public fields
 * readable, plus the wallet's public descriptors for singlesig keys, so the
 * account still loads, syncs and makes addresses with the PIN alone.
 */
function sealSecret(
  secret: UnlockedSecret,
  passwordKey: PasswordKey,
  publicFields: PublicSecretFields,
  walletDescriptors: WalletDescriptors | undefined
): Secret {
  const { cipher, iv, tag } = aesGcmEncrypt(
    JSON.stringify(UnlockedSecretSchema.parse(secret)),
    passwordKey.key
  )
  return {
    ...publicFields,
    locked: {
      cipher,
      iv,
      kdf: passwordKey.kdf,
      salt: passwordKey.salt,
      tag,
      v: ENVELOPE_VERSION
    },
    ...(walletDescriptors && { walletDescriptors })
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
  try {
    const plaintext = aesGcmDecrypt(envelope, key)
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
  getLockedEnvelope,
  hasPrivateMaterial,
  isSecretLocked,
  openEnvelope,
  type PasswordKey,
  type PublicSecretFields,
  sealSecret,
  type WalletDescriptors
}
