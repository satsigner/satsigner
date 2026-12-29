import { z } from 'zod'

import {
  ACCOUNT_PASSWORD_JOURNAL_PREFIX,
  MAX_ACCOUNT_KEY_SLOTS
} from '@/config/auth'
import {
  deleteItem,
  getItem,
  getKeySecret,
  setItem,
  storeKeySecret
} from '@/storage/encrypted'
import type {
  Account,
  LockedSecretEnvelope,
  Secret,
  UnlockedSecret
} from '@/types/models/Account'
import { SecretSchema } from '@/types/models/Account'
import {
  derivePasswordKey,
  derivePasswordKeyFromEnvelope,
  getLockedEnvelope,
  openEnvelope,
  sealSecret
} from '@/utils/accountPasswordEnvelope'
import type { PasswordKey } from '@/utils/accountPasswordEnvelope'
import { aesDecrypt, aesEncrypt, randomIv } from '@/utils/crypto'
import { getPin } from '@/utils/pin'

/**
 * Account password adapter: the one place that reads, seals and opens
 * password envelopes. Nothing — not xpubs, descriptors, fingerprints or
 * private keys — is left readable outside the envelope with PIN alone.
 */

type AccountKeys = Pick<Account, 'id' | 'keys'>

type UnlockedVaultResult = {
  passwordKey: PasswordKey
  secrets: UnlockedSecret[]
}

/**
 * Every key's next secret, written before any key changes. Encrypted under
 * the PIN like the secrets themselves, since removing a password puts the
 * open seed in it.
 */
const AccountPasswordJournalSchema = z.object({
  next: z.array(z.string())
})

type AccountPasswordJournal = z.infer<typeof AccountPasswordJournalSchema>

function journalKey(accountId: string) {
  return `${ACCOUNT_PASSWORD_JOURNAL_PREFIX}.${accountId}`
}

async function readStoredSecret(
  accountId: string,
  keyIndex: number,
  pin: string
): Promise<{ secret: Secret }> {
  const stored = await getKeySecret(accountId, keyIndex)
  if (!stored) {
    throw new Error(`Key secret not found (key #${keyIndex})`)
  }
  const plaintext = await aesDecrypt(stored.secret, pin, stored.iv)
  return { secret: SecretSchema.parse(JSON.parse(plaintext)) }
}

async function writeStoredSecret(
  accountId: string,
  keyIndex: number,
  plaintext: string,
  pin: string
) {
  const iv = randomIv()
  const secret = await aesEncrypt(plaintext, pin, iv)
  await storeKeySecret(accountId, keyIndex, secret, iv)
}

async function readJournal(
  accountId: string,
  pin: string
): Promise<AccountPasswordJournal | null> {
  const raw = await getItem(journalKey(accountId))
  if (!raw) {
    return null
  }
  try {
    const { iv, secret } = z
      .object({ iv: z.string(), secret: z.string() })
      .parse(JSON.parse(raw))
    const plaintext = await aesDecrypt(secret, pin, iv)
    const parsed = AccountPasswordJournalSchema.safeParse(JSON.parse(plaintext))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

async function writeJournal(
  accountId: string,
  journal: AccountPasswordJournal,
  pin: string
) {
  const iv = randomIv()
  const secret = await aesEncrypt(JSON.stringify(journal), pin, iv)
  await setItem(journalKey(accountId), JSON.stringify({ iv, secret }))
}

/**
 * Replaces every key secret of the account, all or nothing. The journal
 * holds the full next set, so a crash mid-way is finished on the next read.
 */
async function replaceAccountSecrets(
  account: AccountKeys,
  next: string[],
  pin: string
): Promise<void> {
  await writeJournal(account.id, { next }, pin)
  for (const [keyIndex, plaintext] of next.entries()) {
    await writeStoredSecret(account.id, keyIndex, plaintext, pin)
  }
  await deleteItem(journalKey(account.id))
}

/**
 * Completes a password change cut short by a crash: the journal is written
 * only once every new secret is ready, so finishing forward is always safe.
 */
async function applyPendingAccountPasswordChange(
  account: Pick<Account, 'id'>,
  pin: string
): Promise<void> {
  const journal = await readJournal(account.id, pin)
  if (!journal) {
    return
  }
  for (const [keyIndex, plaintext] of journal.next.entries()) {
    await writeStoredSecret(account.id, keyIndex, plaintext, pin)
  }
  await deleteItem(journalKey(account.id))
}

/**
 * Reads all stored key secrets for an account. When the account is a locked
 * stub (`keys.length === 0`), probes SecureStore slots `0..MAX_ACCOUNT_KEY_SLOTS-1`
 * until the first empty slot so `key_count` never has to sit in SQLite.
 */
async function readAccountSecrets(account: AccountKeys, pin: string) {
  await applyPendingAccountPasswordChange(account, pin)
  if (account.keys.length > 0) {
    return Promise.all(
      account.keys.map((_, keyIndex) =>
        readStoredSecret(account.id, keyIndex, pin)
      )
    )
  }
  const results: { secret: Secret }[] = []
  for (let keyIndex = 0; keyIndex < MAX_ACCOUNT_KEY_SLOTS; keyIndex += 1) {
    const stored = await getKeySecret(account.id, keyIndex)
    if (!stored) {
      break
    }
    const plaintext = await aesDecrypt(stored.secret, pin, stored.iv)
    results.push({ secret: SecretSchema.parse(JSON.parse(plaintext)) })
  }
  return results
}

/** Reads the raw PIN-decrypted secrets (with `locked` envelopes intact) for backup export. */
async function readRawAccountSecrets(account: AccountKeys): Promise<Secret[]> {
  const pin = await getPin()
  const entries = await readAccountSecrets(account, pin)
  return entries.map(({ secret }) => secret)
}

function firstEnvelope(secrets: { secret: Secret }[]) {
  return secrets
    .map(({ secret }) => getLockedEnvelope(secret))
    .find((envelope): envelope is LockedSecretEnvelope => !!envelope)
}

function sealAll(
  unlocked: UnlockedSecret[],
  passwordKey: PasswordKey
): string[] {
  return unlocked.map((secret) =>
    JSON.stringify(sealSecret(secret, passwordKey))
  )
}

/** Stores a new list of key secrets, sealed when the account has a password. */
async function storeAccountSecrets(
  account: AccountKeys,
  secrets: UnlockedSecret[],
  passwordKey?: PasswordKey
): Promise<void> {
  const next = passwordKey
    ? sealAll(secrets, passwordKey)
    : secrets.map((secret) => JSON.stringify(secret))
  await replaceAccountSecrets(account, next, await getPin())
}

/** True when any key of the account is sealed under a password. */
async function isAccountPasswordProtected(
  account: AccountKeys
): Promise<boolean> {
  const pin = await getPin()
  const secrets = await readAccountSecrets(account, pin)
  return firstEnvelope(secrets) !== undefined
}

/**
 * Seals EVERY key of the account (seeds, WIFs, xpubs, descriptors) under the
 * password so nothing is readable with PIN alone.
 */
async function setAccountPassword(
  account: AccountKeys,
  password: string
): Promise<UnlockedVaultResult> {
  const pin = await getPin()
  const secrets = await readAccountSecrets(account, pin)
  if (firstEnvelope(secrets)) {
    throw new Error('Account is already password protected')
  }
  if (secrets.length === 0) {
    throw new Error('Account has no keys to protect')
  }
  const unlocked = secrets.map(({ secret }) => secret)
  const passwordKey = await derivePasswordKey(password)
  const next = sealAll(unlocked, passwordKey)
  await replaceAccountSecrets(account, next, pin)
  return { passwordKey, secrets: unlocked }
}

/**
 * Unlocks all key secrets AND returns the derived PasswordKey so the caller
 * can also open and re-encrypt the SQLite `locked_data` vault with one KDF run.
 */
async function unlockAccountSecretsWithKey(
  account: AccountKeys,
  password: string
): Promise<UnlockedVaultResult | null> {
  const pin = await getPin()
  const secrets = await readAccountSecrets(account, pin)
  const envelope = firstEnvelope(secrets)
  if (!envelope) {
    return null
  }
  const passwordKey = await derivePasswordKeyFromEnvelope(envelope, password)
  const opened: UnlockedSecret[] = []
  for (const { secret } of secrets) {
    if (!secret.locked) {
      opened.push(secret)
      continue
    }
    const unlocked = openEnvelope(secret.locked, passwordKey.key)
    if (!unlocked) {
      return null
    }
    opened.push(unlocked)
  }
  return { passwordKey, secrets: opened }
}

/**
 * Every key secret with its full material back, or null on a wrong password.
 * The result lives only as long as the caller keeps it.
 */
async function unlockAccountSecrets(
  account: AccountKeys,
  password: string
): Promise<UnlockedSecret[] | null> {
  const pin = await getPin()
  const secrets = await readAccountSecrets(account, pin)
  const envelope = firstEnvelope(secrets)
  if (!envelope) {
    return secrets.map(({ secret }) => secret)
  }
  const result = await unlockAccountSecretsWithKey(account, password)
  return result ? result.secrets : null
}

async function verifyAccountPassword(
  account: AccountKeys,
  password: string
): Promise<boolean> {
  return (await unlockAccountSecrets(account, password)) !== null
}

async function changeAccountPassword(
  account: AccountKeys,
  currentPassword: string,
  nextPassword: string
): Promise<UnlockedVaultResult | null> {
  const unlocked = await unlockAccountSecrets(account, currentPassword)
  if (!unlocked) {
    return null
  }
  const passwordKey = await derivePasswordKey(nextPassword)
  await storeAccountSecrets(account, unlocked, passwordKey)
  return { passwordKey, secrets: unlocked }
}

async function removeAccountPassword(
  account: AccountKeys,
  password: string
): Promise<UnlockedSecret[] | null> {
  const unlocked = await unlockAccountSecrets(account, password)
  if (!unlocked) {
    return null
  }
  await storeAccountSecrets(account, unlocked)
  return unlocked
}

function clearAccountPasswordJournal(accountId: string): Promise<void> {
  return deleteItem(journalKey(accountId))
}

export {
  applyPendingAccountPasswordChange,
  changeAccountPassword,
  clearAccountPasswordJournal,
  isAccountPasswordProtected,
  readRawAccountSecrets,
  removeAccountPassword,
  setAccountPassword,
  storeAccountSecrets,
  unlockAccountSecrets,
  unlockAccountSecretsWithKey,
  type UnlockedVaultResult,
  verifyAccountPassword
}
