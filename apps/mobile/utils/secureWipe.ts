import { DURESS_KDF_KEY, DURESS_PIN_KEY, SALT_KEY_DURESS } from '@/config/auth'
import { LAST_ROUTE_STORAGE_KEY } from '@/constants/navigation'
import { deleteChatMessagesForIdentity } from '@/db/mutations/nostrChat'
import { clearAllCache } from '@/db/nostrCache'
import { clearMessageState } from '@/db/nostrMessageState'
import { clearNostrProcessedEvents } from '@/db/nostrProcessedEvents'
import { teardownAllNip46Sessions } from '@/services/nip46Sessions'
import { deleteArkDatadir } from '@/storage/arkDatadir'
import {
  deleteAllKeySecrets,
  deleteArkMnemonic,
  deleteEcashMnemonic,
  deleteItem,
  getItem
} from '@/storage/encrypted'
import { clearNostrFollowCaches } from '@/storage/mmkv'
import { useAccountsStore } from '@/store/accounts'
import { useArkStore } from '@/store/ark'
import { useArkExitClaimsStore } from '@/store/arkExitClaims'
import { useArkSwapsStore } from '@/store/arkSwaps'
import { useAuthStore } from '@/store/auth'
import { useBlockchainStore } from '@/store/blockchain'
import { useEcashStore } from '@/store/ecash'
import { useEcashAccountBuilderStore } from '@/store/ecashAccountBuilder'
import { useLightningStore } from '@/store/lightning'
import { useNostrStore } from '@/store/nostr'
import { useNostrChatSettingsStore } from '@/store/nostrChatSettings'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { useNostrIdentityDraftStore } from '@/store/nostrIdentityDraft'
import { useNostrVideoStore } from '@/store/nostrVideo'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { useWalletsStore } from '@/store/wallets'
import { wipeDevConsoleLog } from '@/utils/devConsole'
import { closeActiveChatPipeline } from '@/utils/nostrChat'
import { stopNostrLifecycle } from '@/utils/nostrLifecycle'
import { deleteAllNostrSecretsForWipe } from '@/utils/nostrSecrets'
import { nostrSyncService } from '@/utils/nostrSyncService'
import {
  deleteAllRpcCredentialsSafe,
  deleteLndSecretsSafe
} from '@/utils/serviceSecrets'
import { teardownUnlockedSessionSafe } from '@/utils/sessionTeardown'

/**
 * Nostr data kept in SQLite outside the account rows: event cache, dedupe,
 * and the ids of the wraps sent and the messages deleted.
 */
function wipeNostrSqliteData(): boolean {
  let allCleared = true
  for (const wipe of [
    clearAllCache,
    clearNostrProcessedEvents,
    clearMessageState
  ]) {
    try {
      wipe()
    } catch {
      allCleared = false
    }
  }
  return allCleared
}

/**
 * Best-effort wipe of wallet secrets and local account state for duress PIN.
 * Clears SecureStore mnemonics/keys/nostr/LND/RPC, MMKV identity/LND config,
 * and in-memory stores. Throws if any secret, datadir, SQLite table, or
 * duress PIN deletion failed so max-tries wipe stays locked for retry.
 */
export async function secureWipeAllWalletData(): Promise<void> {
  const { accounts } = useAccountsStore.getState()
  const { identities } = useNostrIdentityStore.getState()
  let hadWipeFailure = false

  stopNostrLifecycle()
  // Ark daemons must stop before their datadirs are deleted below.
  await teardownUnlockedSessionSafe()
  teardownAllNip46Sessions()
  closeActiveChatPipeline()
  useNostrVideoStore.getState().releaseAllVideos()
  await nostrSyncService.stopAll().catch(() => undefined)

  const keyResults = await Promise.allSettled(
    accounts.map((account) =>
      deleteAllKeySecrets(account.id, account.keys.length)
    )
  )
  const failedAccountIds = new Set<string>()
  for (const [index, result] of keyResults.entries()) {
    if (result.status === 'rejected') {
      hadWipeFailure = true
      failedAccountIds.add(accounts[index].id)
    }
  }

  try {
    await deleteAllNostrSecretsForWipe(
      identities.map((identity) => identity.npub),
      accounts.map((account) => account.id)
    )
  } catch {
    hadWipeFailure = true
  }

  for (const identity of identities) {
    try {
      deleteChatMessagesForIdentity(identity.npub)
    } catch {
      hadWipeFailure = true
    }
  }

  await deleteLndSecretsSafe()
  await deleteAllRpcCredentialsSafe()

  const { accounts: ecashAccounts } = useEcashStore.getState()
  const ecashResults = await Promise.allSettled(
    ecashAccounts.map((account) => deleteEcashMnemonic(account.id))
  )
  const failedEcashAccountIds = new Set<string>()
  for (const [index, result] of ecashResults.entries()) {
    if (result.status === 'rejected') {
      hadWipeFailure = true
      failedEcashAccountIds.add(ecashAccounts[index].id)
    }
  }

  const { accounts: arkAccounts } = useArkStore.getState()
  const arkResults = await Promise.allSettled(
    arkAccounts.map(async (account) => {
      await deleteArkMnemonic(account.id)
      await deleteArkDatadir(account.id)
    })
  )
  const failedArkAccountIds = new Set<string>()
  for (const [index, result] of arkResults.entries()) {
    if (result.status === 'rejected') {
      hadWipeFailure = true
      failedArkAccountIds.add(arkAccounts[index].id)
    }
  }

  const { deleteAccount, deleteAccounts, deleteTags } =
    useAccountsStore.getState()
  if (failedAccountIds.size === 0) {
    await deleteAccounts()
  } else {
    for (const account of accounts) {
      if (!failedAccountIds.has(account.id)) {
        await deleteAccount(account.id)
      }
    }
  }
  deleteTags()
  useWalletsStore.getState().deleteWallets()
  if (failedEcashAccountIds.size === 0) {
    useEcashStore.getState().clearAllData()
  } else {
    useEcashStore.setState({
      accounts: ecashAccounts.filter((account) =>
        failedEcashAccountIds.has(account.id)
      ),
      activeAccountId: null,
      counters: {},
      mints: {},
      proofs: {},
      quotes: {},
      transactions: {}
    })
  }
  useEcashAccountBuilderStore.getState().clearAccount()
  if (failedArkAccountIds.size === 0) {
    useArkStore.getState().clearAllData()
  } else {
    useArkStore.setState({
      accounts: arkAccounts.filter((account) =>
        failedArkAccountIds.has(account.id)
      )
    })
  }
  useArkSwapsStore.getState().clearAllData()
  useArkExitClaimsStore.getState().clearAllData()
  useTransactionBuilderStore.getState().clearAllData()
  await useNostrIdentityStore.getState().clearAll()
  useNostrIdentityDraftStore.getState().clearDraft()
  useNostrStore.getState().clearAllNostrState()
  useNostrChatSettingsStore.getState().clearAll()
  if (!wipeNostrSqliteData()) {
    hadWipeFailure = true
  }
  useLightningStore.getState().clearConfig()
  clearNostrFollowCaches()
  try {
    wipeDevConsoleLog()
  } catch {
    /* best-effort: continue wiping remaining data */
  }

  useBlockchainStore.getState().stripAllRpcCredentials()

  // A backup restore waiting for the next unlock would put the wiped wallets
  // back, and the page history, the last route and the restored server
  // warning are a trail of what was there.
  const {
    clearDuressPin,
    clearPageHistory,
    setPendingRecoverData,
    setRestoredPublicServerName,
    setSkipPin
  } = useAuthStore.getState()
  setPendingRecoverData(null)
  setRestoredPublicServerName(null)
  clearPageHistory()
  await deleteItem(LAST_ROUTE_STORAGE_KEY).catch(() => undefined)
  setSkipPin(false)
  try {
    await clearDuressPin()
  } catch {
    hadWipeFailure = true
  }

  if (hadWipeFailure) {
    throw new Error('Incomplete secure wipe')
  }
}

/**
 * Wipe after the last wrong PIN, back to a fresh install. Unlike the duress
 * wipe, the main PIN material goes too: setting the next PIN would otherwise
 * re-encrypt any secret that survived to the new owner's PIN.
 *
 * Returns false when that PIN material is still stored. The app stays locked
 * so the next PIN setup cannot re-encrypt leftovers.
 */
export async function secureWipeAfterMaxPinTries(): Promise<boolean> {
  try {
    await secureWipeAllWalletData()
  } catch {
    return false
  }

  const {
    clearPin,
    resetPinTries,
    setFirstTime,
    setLockTriggered,
    setRequiresAuth
  } = useAuthStore.getState()
  try {
    await clearPin()
  } catch {
    return false
  }
  setFirstTime(true)
  setRequiresAuth(false)
  setLockTriggered(false)
  resetPinTries()
  return true
}

/** True once the duress PIN, its KDF, and its salt are gone from storage. */
export async function isDuressPinRemoved(): Promise<boolean> {
  const [pin, kdf, salt] = await Promise.all([
    getItem(DURESS_PIN_KEY),
    getItem(DURESS_KDF_KEY),
    getItem(SALT_KEY_DURESS)
  ])
  return !pin && !kdf && !salt
}
