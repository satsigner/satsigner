import { writeLockedAccount } from '@/db/mutations/accounts'
import { getAccountLockedData } from '@/db/queries/accounts'
import {
  deleteArkMnemonic,
  deleteEcashMnemonic,
  deleteKeySecret,
  deleteNostrAccountSecret,
  deleteNostrIdentitySecret,
  getAccountPasswordJournal,
  getArkMnemonic,
  getEcashMnemonic,
  getKeySecret,
  getNostrAccountSecret,
  getNostrIdentitySecret,
  storeAccountPasswordJournal,
  storeArkMnemonic,
  storeEcashMnemonic,
  storeKeySecret,
  storeNostrAccountSecret,
  storeNostrIdentitySecret
} from '@/storage/encrypted'
import { useAccountsStore } from '@/store/accounts'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import type {
  Account,
  EncryptedKeySecret,
  LockedSecretEnvelope
} from '@/types/models/Account'
import { getStoredKeySlotCount } from '@/utils/accountVaultData'

type StoredKeySecret = {
  accountId: string
  index: number
  iv: string
  secret: string
}

type StoredMnemonic = {
  accountId: string
  mnemonic: string
}

type StoredAccountSecret = EncryptedKeySecret & { accountId: string }

type StoredNostrIdentitySecret = EncryptedKeySecret & { npub: string }

type StoredLockedData = { accountId: string; envelope: LockedSecretEnvelope }

/**
 * What a restore overwrites outside the in-memory stores: the accounts in
 * SQLite and the secrets in secure storage. Key and nostr secrets and the
 * sealed data of password-protected accounts are copied as stored (already
 * encrypted), so taking the snapshot needs no PIN or password.
 */
export type PersistedSnapshot = {
  accounts: Account[]
  arkMnemonics: StoredMnemonic[]
  ecashMnemonics: StoredMnemonic[]
  keySecrets: StoredKeySecret[]
  lockedData: StoredLockedData[]
  nostrAccountSecrets: StoredAccountSecret[]
  nostrIdentitySecrets: StoredNostrIdentitySecret[]
  passwordJournals: StoredAccountSecret[]
}

export type RestoredAccountSlots = {
  id: string
  keyIndexes: number[]
}

export type RestoredIds = {
  arkAccountIds: string[]
  ecashAccountIds: string[]
  nostrIdentityNpubs: string[]
  restoredAccounts?: RestoredAccountSlots[]
}

async function readKeySecrets(account: Account): Promise<StoredKeySecret[]> {
  const indexes = [
    ...new Set([
      ...Array.from(
        { length: getStoredKeySlotCount(account) },
        (_, index) => index
      ),
      ...account.keys.map((key) => key.index)
    ])
  ]
  const secrets = await Promise.all(
    indexes.map(async (index) => {
      const stored = await getKeySecret(account.id, index)
      return stored ? { accountId: account.id, index, ...stored } : null
    })
  )
  return secrets.filter((secret) => secret !== null)
}

async function readMnemonics(
  accountIds: string[],
  read: (accountId: string) => Promise<string | null>
): Promise<StoredMnemonic[]> {
  const mnemonics = await Promise.all(
    accountIds.map(async (accountId) => {
      const mnemonic = await read(accountId)
      return mnemonic ? { accountId, mnemonic } : null
    })
  )
  return mnemonics.filter((mnemonic) => mnemonic !== null)
}

function readLockedData(accounts: Account[]): StoredLockedData[] {
  return accounts.flatMap((account) => {
    const envelope = account.passwordProtected
      ? getAccountLockedData(account.id)
      : null
    return envelope ? [{ accountId: account.id, envelope }] : []
  })
}

async function readAccountSecrets(
  accountIds: string[],
  read: (accountId: string) => Promise<EncryptedKeySecret | null>
): Promise<StoredAccountSecret[]> {
  const secrets = await Promise.all(
    accountIds.map(async (accountId) => {
      const stored = await read(accountId)
      return stored ? { accountId, ...stored } : null
    })
  )
  return secrets.filter((secret) => secret !== null)
}

async function readNostrIdentitySecrets(
  npubs: string[]
): Promise<StoredNostrIdentitySecret[]> {
  const secrets = await Promise.all(
    npubs.map(async (npub) => {
      const stored = await getNostrIdentitySecret(npub)
      return stored ? { npub, ...stored } : null
    })
  )
  return secrets.filter((secret) => secret !== null)
}

export async function snapshotPersistedState({
  arkAccountIds,
  ecashAccountIds
}: {
  arkAccountIds: string[]
  ecashAccountIds: string[]
}): Promise<PersistedSnapshot> {
  const { accounts } = useAccountsStore.getState()
  const { identities } = useNostrIdentityStore.getState()
  const accountIds = accounts.map((account) => account.id)
  const keySecrets = await Promise.all(accounts.map(readKeySecrets))
  return {
    accounts,
    arkMnemonics: await readMnemonics(arkAccountIds, getArkMnemonic),
    ecashMnemonics: await readMnemonics(ecashAccountIds, getEcashMnemonic),
    keySecrets: keySecrets.flat(),
    lockedData: readLockedData(accounts),
    nostrAccountSecrets: await readAccountSecrets(
      accountIds,
      getNostrAccountSecret
    ),
    nostrIdentitySecrets: await readNostrIdentitySecrets(
      identities.map((identity) => identity.npub)
    ),
    passwordJournals: await readAccountSecrets(
      accountIds,
      getAccountPasswordJournal
    )
  }
}

function idsMissingFrom(ids: string[], keptIds: string[]): string[] {
  const kept = new Set(keptIds)
  return ids.filter((id) => !kept.has(id))
}

function mnemonicAccountIds(mnemonics: StoredMnemonic[]): string[] {
  return mnemonics.map((mnemonic) => mnemonic.accountId)
}

/**
 * Puts back what snapshotPersistedState saved after a restore failed part way:
 * removes the restored accounts and their secrets, re-inserts the previous
 * accounts, and rewrites their key secrets, nostr secrets and mnemonics.
 * Safe to run again if it fails part way.
 */
export async function rollbackPersistedState(
  snapshot: PersistedSnapshot,
  restored: RestoredIds
): Promise<void> {
  const accountsStore = useAccountsStore.getState()
  await accountsStore.deleteAccounts()
  for (const account of snapshot.accounts) {
    accountsStore.addAccount(account)
  }
  // A locked account in the store is only its name; its data comes back from
  // the sealed copy.
  for (const { accountId, envelope } of snapshot.lockedData) {
    const account = snapshot.accounts.find(({ id }) => id === accountId)
    if (account) {
      writeLockedAccount(account, JSON.stringify(envelope))
    }
  }
  for (const { accountId, index, iv, secret } of snapshot.keySecrets) {
    await storeKeySecret(accountId, index, secret, iv)
  }
  // Without it, a password change cut short by a crash could no longer be
  // finished, leaving keys of one account under different passwords.
  for (const { accountId, iv, secret } of snapshot.passwordJournals) {
    await storeAccountPasswordJournal(accountId, secret, iv)
  }
  const snapshotNpubs = snapshot.nostrIdentitySecrets.map(({ npub }) => npub)
  const snapshotKeySecretKeys = new Set(
    snapshot.keySecrets.map(({ accountId, index }) => `${accountId}:${index}`)
  )
  const snapshotNostrAccountIds = new Set(
    snapshot.nostrAccountSecrets.map(({ accountId }) => accountId)
  )
  const restoredAccounts = restored.restoredAccounts ?? []
  const keySecretsToDelete = restoredAccounts.flatMap(({ id, keyIndexes }) =>
    keyIndexes
      .filter((index) => !snapshotKeySecretKeys.has(`${id}:${index}`))
      .map((index) => ({ accountId: id, index }))
  )
  const nostrAccountsToDelete = restoredAccounts
    .map(({ id }) => id)
    .filter((id) => !snapshotNostrAccountIds.has(id))

  await Promise.all([
    ...keySecretsToDelete.map(({ accountId, index }) =>
      deleteKeySecret(accountId, index)
    ),
    ...nostrAccountsToDelete.map((accountId) =>
      deleteNostrAccountSecret(accountId)
    ),
    ...idsMissingFrom(
      restored.ecashAccountIds,
      mnemonicAccountIds(snapshot.ecashMnemonics)
    ).map((id) => deleteEcashMnemonic(id)),
    ...idsMissingFrom(
      restored.arkAccountIds,
      mnemonicAccountIds(snapshot.arkMnemonics)
    ).map((id) => deleteArkMnemonic(id)),
    ...idsMissingFrom(restored.nostrIdentityNpubs, snapshotNpubs).map((npub) =>
      deleteNostrIdentitySecret(npub)
    ),
    ...snapshot.nostrIdentitySecrets.map(({ iv, npub, secret }) =>
      storeNostrIdentitySecret(npub, secret, iv)
    ),
    ...snapshot.nostrAccountSecrets.map(({ accountId, iv, secret }) =>
      storeNostrAccountSecret(accountId, secret, iv)
    ),
    ...snapshot.ecashMnemonics.map(({ accountId, mnemonic }) =>
      storeEcashMnemonic(accountId, mnemonic)
    ),
    ...snapshot.arkMnemonics.map(({ accountId, mnemonic }) =>
      storeArkMnemonic(accountId, mnemonic)
    )
  ])
}
