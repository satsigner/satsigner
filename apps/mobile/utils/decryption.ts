import { getKeySecret } from '@/storage/encrypted'
import { getUnlockedVault } from '@/store/accountVaultSession'
import { SecretSchema } from '@/types/models/Account'
import type {
  Account,
  DecryptedAccount,
  DecryptedKey,
  EncryptedKeySecret,
  Key,
  Secret
} from '@/types/models/Account'
import { aesDecrypt } from '@/utils/crypto'
import { getPin } from '@/utils/pin'

// TODO: create utils to enhance error handling
function addContextToError(
  error: unknown,
  context: string,
  fallbackMessage: string
) {
  return new Error(
    error instanceof Error
      ? `${error.message} ${context}`
      : `${fallbackMessage} ${context}`
  )
}

export async function pinDigestOpensSecret(
  digest: string,
  stored: EncryptedKeySecret
): Promise<boolean> {
  try {
    const plaintext = await aesDecrypt(stored.secret, digest, stored.iv)
    JSON.parse(plaintext)
    return true
  } catch {
    return false
  }
}

export async function decryptAccountKeySecretUsingPin(
  accountId: Account['id'],
  keyIndex: Key['index'],
  pin: string
): Promise<Secret> {
  const unlockedSecret = getUnlockedVault(accountId)?.secrets[keyIndex]
  if (unlockedSecret) {
    return unlockedSecret
  }
  const stored = await getKeySecret(accountId, keyIndex)
  if (!stored) {
    throw new Error(`Key secret not found in secure storage (key #${keyIndex})`)
  }
  return decryptKeySecretUsingPin(stored, pin)
}

export async function decryptAccountKeySecret(
  accountId: Account['id'],
  keyIndex: Key['index']
) {
  const pin = await getPin()
  return decryptAccountKeySecretUsingPin(accountId, keyIndex, pin)
}

export async function decryptKeySecretUsingPin(
  key: Key | EncryptedKeySecret,
  pin: string
): Promise<Secret> {
  if (key.secret !== null && typeof key.secret === 'object') {
    return SecretSchema.parse(key.secret)
  }

  if (!key.secret) {
    if ('accountId' in key && key.accountId) {
      return decryptAccountKeySecretUsingPin(key.accountId, key.index, pin)
    }
    throw new Error(
      'Key secret not available: no in-memory secret and no account context'
    )
  }

  const decryptedSecret = await decryptAesOrThrow(key.secret, pin, key.iv)
  const secretObject = parseSecretJson(decryptedSecret)
  return SecretSchema.parse(secretObject)
}

async function decryptAesOrThrow(
  ciphertext: string,
  pin: string,
  iv: string
): Promise<string> {
  try {
    return await aesDecrypt(ciphertext, pin, iv)
  } catch {
    throw new Error('AES decryption failed')
  }
}

function parseSecretJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error('Invalid JSON object')
  }
}

export async function decryptKeySecret(key: Key | EncryptedKeySecret) {
  const pin = await getPin()
  return decryptKeySecretUsingPin(key, pin)
}

export async function decryptKeySecretAt(
  accountId: string,
  keyIndex: number,
  pin: string
) {
  try {
    return await decryptAccountKeySecretUsingPin(accountId, keyIndex, pin)
  } catch (error) {
    throw addContextToError(error, `[key #${keyIndex}]`, 'Decryption failed')
  }
}

export async function decryptAccountKeySecrets(account: Account) {
  try {
    const secrets: Secret[] = []
    const pin = await getPin()
    for (const key of account.keys) {
      const secret = await decryptKeySecretAt(account.id, key.index, pin)
      secrets.push(secret)
    }
    return secrets
  } catch (error) {
    throw addContextToError(
      error,
      `(account ${account.name})`,
      'Decryption of secret failed'
    )
  }
}

async function tryGetPin(): Promise<string | null> {
  try {
    return await getPin()
  } catch {
    return null
  }
}

/**
 * Decrypts every key secret of the account. A key that fails to decrypt is
 * returned unchanged, so signing can still use the keys that did.
 */
export async function decryptAccountKeysOrFallback(
  account: Pick<Account, 'id' | 'keys'>
) {
  const pin = await tryGetPin()
  if (pin === null) {
    return account.keys
  }
  return Promise.all(
    account.keys.map(async (key) => {
      try {
        const secret = await decryptAccountKeySecretUsingPin(
          account.id,
          key.index,
          pin
        )
        return { ...key, secret }
      } catch {
        return key
      }
    })
  )
}

export async function getAccountWithDecryptedKeys(account: Account) {
  const decryptedSecrets = await decryptAccountKeySecrets(account)
  const decryptedAccount: DecryptedAccount = {
    ...account,
    keys: account.keys.map((key, index) => {
      const decryptedKey: DecryptedKey = {
        ...key,
        secret: decryptedSecrets[index]
      }
      return decryptedKey
    })
  }
  return decryptedAccount
}
