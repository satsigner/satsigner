import { deleteWalletDb } from '@/api/bdk'
import { SUPERSEDED_SYNC_WAIT_TIMEOUT_MS } from '@/constants/sync'
import { writeLockedAccount } from '@/db/mutations/accounts'
import { getAccountById, getAccountLockedData } from '@/db/queries/accounts'
import { clearAccountStatusHashCache } from '@/storage/electrumStatusCache'
import { useAccountsStore } from '@/store/accounts'
import { useAccountVaultSessionStore } from '@/store/accountVaultSession'
import { useWalletsStore } from '@/store/wallets'
import type { Account } from '@/types/models/Account'
import {
  changeAccountPassword,
  removeAccountPassword,
  setAccountPassword,
  unlockAccountSecretsWithKey
} from '@/utils/accountPassword'
import {
  cancelAccountSync,
  waitForAccountSyncWork
} from '@/utils/accountSyncRuns'
import {
  hydrateUnlockedAccount,
  openAccountData,
  sealAccountData
} from '@/utils/accountVaultData'

// The wallet DB and the Electrum status cache both list the account's
// addresses in plaintext, so neither may outlive the unlocked session.
async function closeAndDeleteAccountWallet(accountId: string): Promise<void> {
  cancelAccountSync(accountId)
  await waitForAccountSyncWork(accountId, SUPERSEDED_SYNC_WAIT_TIMEOUT_MS)
  clearAccountStatusHashCache(accountId)
  const dbPath = useWalletsStore.getState().dbPaths[accountId]
  useWalletsStore.getState().removeAccountWallet(accountId)
  if (dbPath) {
    await deleteWalletDb(dbPath)
  }
}

async function protectAccountWithPassword(
  account: Account,
  password: string
): Promise<void> {
  await closeAndDeleteAccountWallet(account.id)
  const vault = await setAccountPassword(account, password)
  useAccountVaultSessionStore.getState().setUnlockedVault(account.id, vault)
  const { accounts, updateAccount } = useAccountsStore.getState()
  const current = accounts.find((a) => a.id === account.id) ?? account
  updateAccount({ ...current, passwordProtected: true })
}

async function unlockAccountVaultFlow(
  accountId: string,
  password: string
): Promise<Account | null> {
  const account = useAccountsStore
    .getState()
    .accounts.find((a) => a.id === accountId)
  if (!account) {
    return null
  }
  const vault = await unlockAccountSecretsWithKey(account, password)
  if (!vault) {
    return null
  }
  const lockedEnvelope = getAccountLockedData(accountId)
  if (lockedEnvelope) {
    const data = openAccountData(lockedEnvelope, vault.passwordKey.key)
    if (!data) {
      return null
    }
    const hydrated = hydrateUnlockedAccount(account, data)
    useAccountVaultSessionStore.getState().setUnlockedVault(accountId, vault)
    useAccountsStore.getState().hydrateUnlockedAccountInStore(hydrated)
    return hydrated
  }
  // Legacy password-protected account (restored from a backup or upgrade that
  // predates locked_data): hydrate from its SQLite row now that the password
  // is verified, then immediately migrate it into locked_data and scrub plaintext.
  useAccountVaultSessionStore.getState().setUnlockedVault(accountId, vault)
  const legacyHydrated = getAccountById(accountId) ?? account
  const migratedEnvelope = sealAccountData(legacyHydrated, vault.passwordKey)
  writeLockedAccount(legacyHydrated, JSON.stringify(migratedEnvelope))
  useAccountsStore.getState().hydrateUnlockedAccountInStore(legacyHydrated)
  return legacyHydrated
}

async function lockAccountVaultFlow(accountId: string): Promise<void> {
  try {
    await closeAndDeleteAccountWallet(accountId)
  } finally {
    useAccountVaultSessionStore.getState().lockAccountVaultState(accountId)
    useAccountsStore.getState().scrubLockedAccountInStore(accountId)
  }
}

async function lockAllAccountVaultsFlow(): Promise<void> {
  const unlockedIds = Object.keys(
    useAccountVaultSessionStore.getState().unlockedVaults
  )
  const protectedWithWallet = useAccountsStore
    .getState()
    .accounts.filter(
      (a) =>
        a.passwordProtected &&
        useWalletsStore.getState().wallets[a.id] !== undefined
    )
    .map((a) => a.id)

  const allIds = [...new Set([...unlockedIds, ...protectedWithWallet])]
  // One account failing to close its wallet must not keep the others open.
  await Promise.allSettled(allIds.map(lockAccountVaultFlow))
  useAccountVaultSessionStore.getState().clearAllUnlockedVaults()
}

async function changeAccountPasswordFlow(
  account: Account,
  currentPassword: string,
  nextPassword: string
): Promise<boolean> {
  cancelAccountSync(account.id)
  await waitForAccountSyncWork(account.id, SUPERSEDED_SYNC_WAIT_TIMEOUT_MS)
  const nextVault = await changeAccountPassword(
    account,
    currentPassword,
    nextPassword
  )
  if (!nextVault) {
    return false
  }
  useAccountVaultSessionStore.getState().setUnlockedVault(account.id, nextVault)
  const current =
    useAccountsStore.getState().accounts.find((a) => a.id === account.id) ??
    account
  const envelope = sealAccountData(current, nextVault.passwordKey)
  writeLockedAccount(current, JSON.stringify(envelope))
  return true
}

async function removeAccountPasswordFlow(
  account: Account,
  password: string
): Promise<boolean> {
  cancelAccountSync(account.id)
  await waitForAccountSyncWork(account.id, SUPERSEDED_SYNC_WAIT_TIMEOUT_MS)
  const unlocked = await removeAccountPassword(account, password)
  if (!unlocked) {
    return false
  }
  useAccountVaultSessionStore.getState().lockAccountVaultState(account.id)
  const { accounts, updateAccount } = useAccountsStore.getState()
  const current = accounts.find((a) => a.id === account.id) ?? account
  updateAccount({ ...current, passwordProtected: false })
  return true
}

export {
  changeAccountPasswordFlow,
  lockAccountVaultFlow,
  lockAllAccountVaultsFlow,
  protectAccountWithPassword,
  removeAccountPasswordFlow,
  unlockAccountVaultFlow
}
