import { z } from 'zod'

import { ACCOUNT_PASSWORD_JOURNAL_PREFIX } from '@/config/auth'
import {
  deleteItem,
  getItem,
  getKeySecret,
  setItem,
  storeKeySecret
} from '@/storage/encrypted'
import type {
  Account,
  Key,
  LockedSecretEnvelope,
  Secret,
  UnlockedSecret
} from '@/types/models/Account'
import { SecretSchema } from '@/types/models/Account'
import {
  deriveEnvelopeKey,
  derivePasswordKey,
  getLockedEnvelope,
  hasPrivateMaterial,
  openEnvelope,
  sealSecret
} from '@/utils/accountPasswordEnvelope'
import type {
  PasswordKey,
  PublicSecretFields,
  WalletDescriptors
} from '@/utils/accountPasswordEnvelope'
import { aesDecrypt, aesEncrypt, randomIv } from '@/utils/crypto'
import { getPin } from '@/utils/pin'

/**
 * Account password adapter: the one place that reads, seals and opens
 * password envelopes. Everything else sees either public fields (PIN only)
 * or a fully unlocked secret it must drop after use.
 */

type AccountKeys = Pick<Account, 'id' | 'keys'>

type PublicFieldsResolver = (
  key: Key,
  secret: UnlockedSecret
) => Promise<{
  publicFields: PublicSecretFields
  walletDescriptors: WalletDescriptors | undefined
}>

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
 * holds both versions, so a crash mid-way is finished on the next read.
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
  account: AccountKeys,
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

async function readAccountSecrets(account: AccountKeys, pin: string) {
  await applyPendingAccountPasswordChange(account, pin)
  return Promise.all(
    account.keys.map((_, keyIndex) =>
      readStoredSecret(account.id, keyIndex, pin)
    )
  )
}

function firstEnvelope(secrets: { secret: Secret }[]) {
  return secrets
    .map(({ secret }) => getLockedEnvelope(secret))
    .find((envelope): envelope is LockedSecretEnvelope => !!envelope)
}

function sealAll(
  account: AccountKeys,
  unlocked: UnlockedSecret[],
  passwordKey: PasswordKey,
  resolvePublic: PublicFieldsResolver
): Promise<string[]> {
  return Promise.all(
    unlocked.map(async (secret, keyIndex) => {
      if (!hasPrivateMaterial(secret)) {
        return JSON.stringify(secret)
      }
      const { publicFields, walletDescriptors } = await resolvePublic(
        account.keys[keyIndex],
        secret
      )
      return JSON.stringify(
        sealSecret(secret, passwordKey, publicFields, walletDescriptors)
      )
    })
  )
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
 * Seals the private keys of every key under the password. Keys without
 * private material (xpubs, watch-only) stay as they are; an account with
 * none is refused, as a password would protect nothing.
 */
async function setAccountPassword(
  account: AccountKeys,
  password: string,
  resolvePublic: PublicFieldsResolver
): Promise<void> {
  const pin = await getPin()
  const secrets = await readAccountSecrets(account, pin)
  if (firstEnvelope(secrets)) {
    throw new Error('Account is already password protected')
  }
  const unlocked = secrets.map(({ secret }) => secret)
  if (!unlocked.some(hasPrivateMaterial)) {
    throw new Error('Account has no private keys to protect')
  }
  const passwordKey = await derivePasswordKey(password)
  const next = await sealAll(account, unlocked, passwordKey, resolvePublic)
  await replaceAccountSecrets(account, next, pin)
}

/**
 * Every key secret with its private material back, or null on a wrong
 * password. The result lives only as long as the caller keeps it.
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
  const key = await deriveEnvelopeKey(envelope, password)
  const opened: UnlockedSecret[] = []
  for (const { secret } of secrets) {
    if (!secret.locked) {
      opened.push(secret)
      continue
    }
    const unlocked = openEnvelope(secret.locked, key)
    if (!unlocked) {
      return null
    }
    opened.push(unlocked)
  }
  return opened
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
  nextPassword: string,
  resolvePublic: PublicFieldsResolver
): Promise<boolean> {
  const unlocked = await unlockAccountSecrets(account, currentPassword)
  if (!unlocked) {
    return false
  }
  const passwordKey = await derivePasswordKey(nextPassword)
  const next = await sealAll(account, unlocked, passwordKey, resolvePublic)
  await replaceAccountSecrets(account, next, await getPin())
  return true
}

async function removeAccountPassword(
  account: AccountKeys,
  password: string
): Promise<boolean> {
  const unlocked = await unlockAccountSecrets(account, password)
  if (!unlocked) {
    return false
  }
  await replaceAccountSecrets(
    account,
    unlocked.map((secret) => JSON.stringify(secret)),
    await getPin()
  )
  return true
}

function clearAccountPasswordJournal(accountId: string): Promise<void> {
  return deleteItem(journalKey(accountId))
}

export {
  applyPendingAccountPasswordChange,
  changeAccountPassword,
  clearAccountPasswordJournal,
  isAccountPasswordProtected,
  type PublicFieldsResolver,
  removeAccountPassword,
  setAccountPassword,
  unlockAccountSecrets,
  verifyAccountPassword
}
