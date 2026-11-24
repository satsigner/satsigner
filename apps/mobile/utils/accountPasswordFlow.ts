import {
  getWalletDbPath,
  getWalletDescriptorsForDb,
  moveWalletDb
} from '@/api/bdk'
import { SUPERSEDED_SYNC_WAIT_TIMEOUT_MS } from '@/constants/sync'
import { useAccountsStore } from '@/store/accounts'
import { useWalletsStore } from '@/store/wallets'
import type { Account } from '@/types/models/Account'
import {
  changeAccountPassword,
  removeAccountPassword,
  setAccountPassword
} from '@/utils/accountPassword'
import { publicFieldsResolver } from '@/utils/accountPasswordPublic'
import {
  cancelAccountSync,
  waitForAccountSyncWork
} from '@/utils/accountSyncRuns'
import { appNetworkToBdkNetwork } from '@/utils/bitcoin'
import { getAccountWithDecryptedKeys } from '@/utils/decryption'

/**
 * Runs a password change with the account's wallet closed. Setting or
 * removing a password changes the descriptors a singlesig wallet opens
 * from, and its database file is named after them, so the file is moved to
 * the new name and the history is kept instead of rescanned.
 */
async function withWalletReloaded(
  account: Account,
  change: () => Promise<boolean>
): Promise<boolean> {
  cancelAccountSync(account.id)
  await waitForAccountSyncWork(account.id, SUPERSEDED_SYNC_WAIT_TIMEOUT_MS)
  const fromPath = useWalletsStore.getState().dbPaths[account.id]
  useWalletsStore.getState().removeAccountWallet(account.id)
  const changed = await change()
  if (changed && fromPath) {
    await moveDbToCurrentDescriptors(account, fromPath)
  }
  return changed
}

async function moveDbToCurrentDescriptors(account: Account, fromPath: string) {
  const current = useAccountsStore
    .getState()
    .accounts.find((a) => a.id === account.id)
  if (!current || current.policyType !== 'singlesig') {
    return
  }
  const network = appNetworkToBdkNetwork(current.network)
  const decrypted = await getAccountWithDecryptedKeys(current)
  const descriptors = await getWalletDescriptorsForDb(decrypted, network)
  if (!descriptors) {
    return
  }
  const toPath = await getWalletDbPath(descriptors[0], descriptors[1], network)
  await moveWalletDb(fromPath, toPath)
}

function setPasswordProtected(accountId: string, passwordProtected: boolean) {
  const { accounts, updateAccount } = useAccountsStore.getState()
  const current = accounts.find((a) => a.id === accountId)
  if (current) {
    updateAccount({ ...current, passwordProtected })
  }
}

async function protectAccountWithPassword(
  account: Account,
  password: string
): Promise<void> {
  await withWalletReloaded(account, async () => {
    await setAccountPassword(account, password, publicFieldsResolver(account))
    setPasswordProtected(account.id, true)
    return true
  })
}

function changeAccountPasswordFlow(
  account: Account,
  currentPassword: string,
  nextPassword: string
): Promise<boolean> {
  return withWalletReloaded(account, () =>
    changeAccountPassword(
      account,
      currentPassword,
      nextPassword,
      publicFieldsResolver(account)
    )
  )
}

function removeAccountPasswordFlow(
  account: Account,
  password: string
): Promise<boolean> {
  return withWalletReloaded(account, async () => {
    const removed = await removeAccountPassword(account, password)
    if (removed) {
      setPasswordProtected(account.id, false)
    }
    return removed
  })
}

export {
  changeAccountPasswordFlow,
  protectAccountWithPassword,
  removeAccountPasswordFlow
}
