import { INITIAL_DISPLAY_INDEX } from '@/constants/account'
import { SEND_SYNC_WARNING_AFTER_MS } from '@/constants/sync'
import { SELF_SEND_TAG } from '@/constants/transaction'
import { getKeySecret, storeKeySecret } from '@/storage/encrypted'
import {
  getUnlockedVault,
  useAccountVaultSessionStore
} from '@/store/accountVaultSession'
import type { UnlockedAccountVault } from '@/store/accountVaultSession'
import { SecretSchema } from '@/types/models/Account'
import type {
  Account,
  Key,
  Secret,
  UnlockedSecret
} from '@/types/models/Account'
import { sealSecret } from '@/utils/accountPasswordEnvelope'
import { getAccountAddressSets } from '@/utils/address'
import {
  dedupeRepeatedChangeLabel,
  deriveTxFallbackLabel,
  formatChangeLabel,
  isBareChangeLabel,
  upgradeBareChangeLabel
} from '@/utils/autoLabel'
import { aesDecrypt, aesEncrypt, randomIv } from '@/utils/crypto'
import { decryptKeySecret } from '@/utils/decryption'
import { secretHoldsSeed } from '@/utils/key'
import { addLabelTag, addLabelTags, parseLabel } from '@/utils/parse'
import { getPin } from '@/utils/pin'
import { time } from '@/utils/time'
import { isSelfSend } from '@/utils/transaction'
import { getUtxoOutpoint, sumUtxoValues } from '@/utils/utxo'

/**
 * Confirmed UTXOs plus unconfirmed (mempool) value.
 * Use for display; spendability still depends on confirmed coins.
 */
export function getAccountTotalBalance(
  summary: Pick<Account['summary'], 'balance' | 'satsInMempool'>
): number {
  return summary.balance + summary.satsInMempool
}

export type AccountExcludedUtxos = Partial<
  Pick<Account, 'excludedUtxoOutpoints' | 'utxos'>
>

export type AccountBalanceSource = Pick<Account, 'summary'> &
  AccountExcludedUtxos

function getExcludedUtxos({
  excludedUtxoOutpoints = [],
  utxos = []
}: AccountExcludedUtxos) {
  const excluded = new Set(excludedUtxoOutpoints)
  return utxos.filter((utxo) => excluded.has(getUtxoOutpoint(utxo)))
}

export function getExcludedUtxosValue(account: AccountExcludedUtxos): number {
  return sumUtxoValues(getExcludedUtxos(account))
}

/**
 * Total account balance (confirmed + mempool) minus excluded UTXOs.
 */
export function getAccountBalance(account: AccountBalanceSource): number {
  return Math.max(
    0,
    getAccountTotalBalance(account.summary) - getExcludedUtxosValue(account)
  )
}

export function getAccountSpendableUtxoCount(
  account: AccountBalanceSource
): number {
  return Math.max(
    0,
    account.summary.numberOfUtxos - getExcludedUtxos(account).length
  )
}

/**
 * Next displayIndex for a new account, derived from the highest index
 * currently in use rather than accounts.length — length collides with an
 * existing index whenever an account was deleted before this one was added.
 */
export function getNextDisplayIndex(accounts: Account[]): number {
  if (accounts.length === 0) {
    return INITIAL_DISPLAY_INDEX
  }
  return Math.max(...accounts.map((a) => a.displayIndex)) + 1
}

/**
 * The account without what its wallet found on chain, so the next sync scans
 * its history from scratch. Keys, labels, birthday and settings stay.
 */
export function clearAccountChainData(account: Account): Account {
  return {
    ...account,
    addresses: [],
    lastFullCheckAt: undefined,
    lastSyncedAt: undefined,
    rpcLastBlockHash: undefined,
    summary: {
      balance: 0,
      numberOfAddresses: 0,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    transactions: [],
    utxos: []
  }
}

function outputLabelFromTx(
  txLabel: string,
  voutIndex: number,
  isInternal: boolean
) {
  if (!txLabel) {
    return ''
  }
  return isInternal
    ? formatChangeLabel(txLabel)
    : `${txLabel} (output ${voutIndex})`
}

// update labels in the field transactions, utxos, and addresses
// using the field labels.
export function updateAccountObjectLabels(account: Account) {
  const labels = { ...account.labels }
  const updatedAccount: Account = {
    ...account,
    addresses: account.addresses.map((a) => ({ ...a })),
    transactions: account.transactions.map((t) => ({ ...t })),
    utxos: account.utxos.map((u) => ({ ...u }))
  }

  const { internalAddresses, ownAddresses } = getAccountAddressSets(
    updatedAccount.addresses
  )

  for (const [index, utxo] of updatedAccount.utxos.entries()) {
    const utxoRef = getUtxoOutpoint(utxo)
    const rawLabel =
      labels[utxoRef]?.label ||
      (utxo.addressTo ? labels[utxo.addressTo]?.label : undefined)
    const label = rawLabel ? dedupeRepeatedChangeLabel(rawLabel) : ''

    if (label && labels[utxoRef]?.label !== label) {
      labels[utxoRef] = {
        ...labels[utxoRef],
        label,
        ref: utxoRef,
        type: 'output'
      }
    }
    updatedAccount.utxos[index].label = label
  }

  for (const [index, tx] of updatedAccount.transactions.entries()) {
    const { id: txRef, vout, vin } = tx
    const existingTxLabel = labels[txRef]?.label?.trim() ?? ''
    const isUnnamedTx = !existingTxLabel || isBareChangeLabel(existingTxLabel)

    // fall back to tx's output address labels (deduplicated, preferring recipients)
    const baseLabel = isUnnamedTx
      ? addLabelTags(
          deriveTxFallbackLabel(tx.vout, labels, internalAddresses),
          parseLabel(existingTxLabel).tags
        )
      : dedupeRepeatedChangeLabel(existingTxLabel)

    const label = isSelfSend(tx, ownAddresses)
      ? addLabelTag(baseLabel, SELF_SEND_TAG)
      : baseLabel

    if (label && labels[txRef]?.label !== label) {
      labels[txRef] = {
        ...labels[txRef],
        label,
        ref: txRef,
        type: 'tx'
      }
    }

    updatedAccount.transactions[index].label = label

    updatedAccount.transactions[index].vout = vout.map((output, voutIndex) => {
      const outputRef = `${tx.id}:${voutIndex}`
      const outputLabel =
        labels[outputRef]?.label ||
        outputLabelFromTx(
          label,
          voutIndex,
          internalAddresses.has(output.address)
        )
      return {
        ...output,
        label: outputLabel
      }
    })

    updatedAccount.transactions[index].vin = vin.map((input, vinIndex) => {
      const { txid, vout: prevVout } = input.previousOutput
      const inputRef = `${txid}:${prevVout}`
      const inputLabel =
        labels[inputRef]?.label || (label ? `${label} (input ${vinIndex})` : '')
      return {
        ...input,
        label: inputLabel
      }
    })
  }

  for (const [index, utxo] of updatedAccount.utxos.entries()) {
    if (utxo.label && !isBareChangeLabel(utxo.label)) {
      continue
    }
    if (utxo.keychain !== 'internal') {
      continue
    }
    const txLabel = labels[utxo.txid]?.label
    if (!txLabel || isBareChangeLabel(txLabel)) {
      continue
    }
    const derivedLabel = utxo.label
      ? upgradeBareChangeLabel(utxo.label, txLabel)
      : formatChangeLabel(txLabel)
    const utxoRef = getUtxoOutpoint(utxo)
    labels[utxoRef] = {
      ...labels[utxoRef],
      label: derivedLabel,
      ref: utxoRef,
      type: 'output'
    }
    updatedAccount.utxos[index].label = derivedLabel
  }

  for (const [index, addr] of updatedAccount.addresses.entries()) {
    const addressRef = addr.address
    const label = labels[addressRef]?.label
    updatedAccount.addresses[index].label = label || ''
  }

  updatedAccount.labels = { ...labels }

  return updatedAccount
}

function withoutSeed({
  extendedPublicKey,
  externalDescriptor,
  fingerprint,
  internalDescriptor
}: Secret): UnlockedSecret {
  return {
    extendedPublicKey,
    externalDescriptor,
    fingerprint,
    internalDescriptor
  }
}

async function dropSeedFromUnlockedKey(
  accountId: string,
  keyIndex: number,
  { passwordKey, secrets }: UnlockedAccountVault
) {
  const secret = withoutSeed(secrets[keyIndex])
  const iv = randomIv()
  const encryptedSecret = await aesEncrypt(
    JSON.stringify(sealSecret(secret, passwordKey)),
    await getPin(),
    iv
  )
  await storeKeySecret(accountId, keyIndex, encryptedSecret, iv)

  // The app may have locked meanwhile, which must not reopen the vault.
  const vault = getUnlockedVault(accountId)
  if (vault) {
    useAccountVaultSessionStore.getState().setUnlockedVault(accountId, {
      ...vault,
      secrets: vault.secrets.map((current, slot) =>
        slot === keyIndex ? secret : current
      )
    })
  }
}

/** Deletes the seed for good and keeps the public key, so the account still syncs. */
export async function dropSeedFromKey(
  accountId: string,
  key: Key,
  keyIndex: number
) {
  const unlockedVault = getUnlockedVault(accountId)
  if (unlockedVault) {
    await dropSeedFromUnlockedKey(accountId, keyIndex, unlockedVault)
    return { ...key }
  }

  const pin = await getPin()
  const stored = await getKeySecret(accountId, keyIndex)
  if (!stored) {
    throw new Error('Key secret not found in secure storage')
  }

  const decryptedString = await aesDecrypt(stored.secret, pin, stored.iv)
  const decryptedSecret = SecretSchema.parse(JSON.parse(decryptedString))
  // The password envelope also holds the xpub, fingerprint and descriptors;
  // stripping it would leave the key with nothing.
  if (decryptedSecret.locked) {
    throw new Error('Cannot drop the seed of a password-protected key')
  }
  const stringifiedSecret = JSON.stringify(withoutSeed(decryptedSecret))
  const encryptedSecret = await aesEncrypt(stringifiedSecret, pin, stored.iv)
  await storeKeySecret(accountId, keyIndex, encryptedSecret, stored.iv)
  return { ...key }
}

/**
 * Strip mnemonic from an in-memory key (builder flow, not yet persisted).
 * For persisted keys, use dropSeedFromKey which reads/writes secure store.
 */
export function dropSeedFromKeyInMemory(key: Key): Key {
  const { secret } = key
  if (typeof secret !== 'object') {
    throw new TypeError('Expected unencrypted secret object')
  }
  return { ...key, secret: withoutSeed(secret) }
}

/**
 * Key slot the user reset: source and secret are cleared, so the key controls
 * show it as unfilled ("select key source") until a new key is set.
 */
export function createResetKey(index: Key['index']): Key {
  return {
    creationType: undefined,
    fingerprint: undefined,
    index,
    iv: '',
    mnemonicWordCount: undefined,
    name: '',
    scriptVersion: undefined,
    secret: ''
  }
}

/** A single imported address has no wallet, so it cannot derive or spend. */
export function isImportedAddressAccount(
  account: Pick<Account, 'keys'>
): boolean {
  return account.keys[0]?.creationType === 'importAddress'
}

export function isZeroFingerprint(fingerprint?: string): boolean {
  return !fingerprint || /^0+$/.test(fingerprint)
}

export function getAccountFingerprint(
  account: Account,
  decryptedKeys?: Key[]
): string {
  if (!account?.keys?.length) {
    return ''
  }

  const [firstKey] = account.keys

  if (decryptedKeys && decryptedKeys.length > 0) {
    const [decryptedKey] = decryptedKeys
    if (decryptedKey) {
      if (
        typeof decryptedKey.secret === 'object' &&
        decryptedKey.secret.fingerprint
      ) {
        return decryptedKey.secret.fingerprint
      }
      if (decryptedKey.fingerprint) {
        return decryptedKey.fingerprint
      }
    }
  }

  if (typeof firstKey.secret === 'object' && firstKey.secret.fingerprint) {
    return firstKey.secret.fingerprint
  }

  if (firstKey.fingerprint) {
    return firstKey.fingerprint
  }

  return ''
}

export function getAccountFingerprintWithDecryption(
  account: Account
): Promise<string> {
  return getKeyFingerprint(account.keys[0])
}

export async function getKeyFingerprint(key: Key): Promise<string> {
  if (key.fingerprint) {
    return key.fingerprint
  }
  const decryptedSecret = await decryptKeySecret(key)
  return decryptedSecret.fingerprint || ''
}

/**
 * Whether to warn before building a transaction: the account never synced,
 * or its last sync is older than SEND_SYNC_WARNING_AFTER_MS. A sync that is
 * running right now doesn't count as fresh, since it may still fail.
 */
export function shouldWarnBeforeSend(
  { lastSyncedAt }: Pick<Account, 'lastSyncedAt'>,
  now = time.now()
): boolean {
  if (!lastSyncedAt) {
    return true
  }
  const syncedMs = new Date(lastSyncedAt).getTime()
  if (Number.isNaN(syncedMs)) {
    return true
  }
  return now - syncedMs > SEND_SYNC_WARNING_AFTER_MS
}

// An account that never synced is due regardless of the delay. Accounts
// created by older versions carry their creation time in lastSyncedAt, so an
// unsynced status makes it due too.
export function isAutoSyncDue(
  { lastSyncedAt, syncStatus }: Pick<Account, 'lastSyncedAt' | 'syncStatus'>,
  delayMinutes: number,
  now = time.now()
) {
  if (!lastSyncedAt || syncStatus === 'unsynced') {
    return true
  }
  return now >= time.minutesAfter(lastSyncedAt, delayMinutes)
}

export function haveSameKeys(keys: Key[], otherKeys: Key[]) {
  return (
    keys === otherKeys || JSON.stringify(keys) === JSON.stringify(otherKeys)
  )
}

// True when the (decrypted) key keeps its mnemonic on this device, readable
// or locked under an account password.
export function hasStoredMnemonic(key: Key | undefined) {
  const secret = key?.secret
  return typeof secret === 'object' && secretHoldsSeed(secret)
}

function hasLabelOfType(
  labels: Account['labels'],
  ref: string,
  type: Account['labels'][string]['type']
) {
  const label = labels[ref]
  return label?.type === type && label.label.trim() !== ''
}

// Counts only labels that belong to the account's current transactions,
// UTXOs and addresses; propagated labels for spent or foreign outputs and
// addresses are left out.
export function getAccountLabelCounts(
  account: Pick<Account, 'addresses' | 'labels' | 'transactions' | 'utxos'>
) {
  const { labels } = account
  return {
    addresses: {
      labeled: account.addresses.filter((address) =>
        hasLabelOfType(labels, address.address, 'addr')
      ).length,
      total: account.addresses.length
    },
    transactions: {
      labeled: account.transactions.filter((transaction) =>
        hasLabelOfType(labels, transaction.id, 'tx')
      ).length,
      total: account.transactions.length
    },
    utxos: {
      labeled: account.utxos.filter((utxo) =>
        hasLabelOfType(labels, getUtxoOutpoint(utxo), 'output')
      ).length,
      total: account.utxos.length
    }
  }
}
