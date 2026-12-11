import { deleteWalletDb } from '@/api/bdk'
import { SUPERSEDED_SYNC_WAIT_TIMEOUT_MS } from '@/constants/sync'
import { useAccountsStore } from '@/store/accounts'
import { useAccountVaultSessionStore } from '@/store/accountVaultSession'
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'
import { useWalletsStore } from '@/store/wallets'
import type { Account } from '@/types/models/Account'
import {
  cancelAccountSync,
  waitForAccountSyncWork
} from '@/utils/accountSyncRuns'

/**
 * Removes a bitcoin account and everything kept for it: key secrets, nostr
 * state, the loaded wallet, its database file and its payjoin sessions.
 *
 * A queued or running sync is cancelled first and given time to let go of the
 * database, or it would write the history back after the file is gone.
 */
async function deleteBitcoinAccount(accountId: Account['id']): Promise<void> {
  cancelAccountSync(accountId)
  await waitForAccountSyncWork(accountId, SUPERSEDED_SYNC_WAIT_TIMEOUT_MS)

  const dbPath = useWalletsStore.getState().dbPaths[accountId]
  useAccountVaultSessionStore.getState().lockAccountVaultState(accountId)
  useAccountsStore.getState().deleteAccount(accountId)
  useWalletsStore.getState().removeAccountWallet(accountId)
  removeAccountPayjoinSessions(accountId)
  if (dbPath) {
    await deleteWalletDb(dbPath)
  }
}

function removeAccountPayjoinSessions(accountId: Account['id']) {
  const { removeSession, sessions } = usePayjoinSessionsStore.getState()
  for (const session of sessions) {
    if (session.accountId === accountId) {
      removeSession(session.id)
    }
  }
}

export { deleteBitcoinAccount }
