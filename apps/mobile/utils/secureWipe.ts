import { deleteAllWalletDbs } from '@/api/bdk'
import { clearNetworkLog } from '@/api/networkLog/recorder'
import { DURESS_KDF_KEY, DURESS_PIN_KEY, SALT_KEY_DURESS } from '@/config/auth'
import { LAST_ROUTE_STORAGE_KEY } from '@/constants/navigation'
import { deleteAllArkLabels } from '@/db/mutations/arkLabels'
import {
  deleteAllChatMessages,
  deleteChatMessagesForIdentity
} from '@/db/mutations/nostrChat'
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
import { clearNostrFollowCaches, mmkvStorage } from '@/storage/mmkv'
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
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { useWalletsStore } from '@/store/wallets'
import { useWifSweepDraftStore } from '@/store/wifSweepDraft'
import { cancelAllAccountSyncs } from '@/utils/accountSyncRuns'
import { getStoredKeySlotCount } from '@/utils/accountVaultData'
import { wipeDevConsoleLog } from '@/utils/devConsole'
import { deleteCopiedFiles } from '@/utils/filesystem'
import { closeActiveChatPipeline } from '@/utils/nostrChat'
import { stopNostrLifecycle } from '@/utils/nostrLifecycle'
import { deleteAllNostrSecretsForWipe } from '@/utils/nostrSecrets'
import { nostrSyncService } from '@/utils/nostrSyncService'
import { isRecord } from '@/utils/object'
import {
  deleteAllRpcCredentialsForWipe,
  deleteLndSecretsForWipe
} from '@/utils/serviceSecrets'
import { teardownUnlockedSessionSafe } from '@/utils/sessionTeardown'

const PENDING_WIPE_RETRY_KEY = 'secureWipe:pendingRetry'

type BitcoinWipeTarget = { id: string; keyCount: number }

type PendingWipeRetry = {
  arkAccountIds: string[]
  bitcoinAccounts: BitcoinWipeTarget[]
  ecashAccountIds: string[]
  nostrAccountIds: string[]
  nostrIdentityNpubs: string[]
}

const EMPTY_PENDING_WIPE_RETRY: PendingWipeRetry = {
  arkAccountIds: [],
  bitcoinAccounts: [],
  ecashAccountIds: [],
  nostrAccountIds: [],
  nostrIdentityNpubs: []
}

function stringsIn(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === 'string')
    : []
}

function isBitcoinWipeTarget(value: unknown): value is BitcoinWipeTarget {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.keyCount === 'number'
  )
}

function readPendingWipeRetry(): PendingWipeRetry {
  try {
    const raw = mmkvStorage.getItem(PENDING_WIPE_RETRY_KEY)
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : null
    if (!isRecord(parsed)) {
      return EMPTY_PENDING_WIPE_RETRY
    }
    return {
      arkAccountIds: stringsIn(parsed.arkAccountIds),
      bitcoinAccounts: Array.isArray(parsed.bitcoinAccounts)
        ? parsed.bitcoinAccounts.filter(isBitcoinWipeTarget)
        : [],
      ecashAccountIds: stringsIn(parsed.ecashAccountIds),
      nostrAccountIds: stringsIn(parsed.nostrAccountIds),
      nostrIdentityNpubs: stringsIn(parsed.nostrIdentityNpubs)
    }
  } catch {
    return EMPTY_PENDING_WIPE_RETRY
  }
}

function writePendingWipeRetry(retry: PendingWipeRetry): boolean {
  const hasAny = Object.values(retry).some((ids) => ids.length > 0)
  try {
    if (!hasAny) {
      mmkvStorage.removeItem(PENDING_WIPE_RETRY_KEY)
    } else {
      mmkvStorage.setItem(PENDING_WIPE_RETRY_KEY, JSON.stringify(retry))
    }
    return true
  } catch {
    return false
  }
}

/**
 * Data kept in SQLite outside the account rows: Ark labels, and the Nostr
 * event cache, dedupe, chat tables, and the ids of the wraps sent and the
 * messages deleted.
 */
function wipeSqliteDataOutsideAccounts(): boolean {
  let allCleared = true
  for (const wipe of [
    deleteAllArkLabels,
    deleteAllChatMessages,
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
 * and in-memory stores. Retains only opaque identifiers of failed deletions
 * in a hidden retry registry so visible account stores stay empty after
 * duress unlock while max-tries wipe can retry on the next attempt.
 */
export async function secureWipeAllWalletData(): Promise<void> {
  const previousRetry = readPendingWipeRetry()
  const { accounts } = useAccountsStore.getState()
  const { identities } = useNostrIdentityStore.getState()
  let hadWipeFailure = false

  // A sync still running would log addresses after the network log is cleared.
  cancelAllAccountSyncs()
  stopNostrLifecycle()
  // Ark daemons must stop before their datadirs are deleted below.
  await teardownUnlockedSessionSafe()
  teardownAllNip46Sessions()
  closeActiveChatPipeline()
  useNostrVideoStore.getState().releaseAllVideos()
  await nostrSyncService.stopAll().catch(() => undefined)

  const bitcoinTargetsMap = new Map<string, number>()
  for (const prev of previousRetry.bitcoinAccounts) {
    bitcoinTargetsMap.set(prev.id, prev.keyCount)
  }
  for (const account of accounts) {
    const existingCount = bitcoinTargetsMap.get(account.id) ?? 0
    bitcoinTargetsMap.set(
      account.id,
      Math.max(existingCount, getStoredKeySlotCount(account))
    )
  }
  const bitcoinTargets = [...bitcoinTargetsMap.entries()].map(
    ([id, keyCount]) => ({ id, keyCount })
  )

  const keyResults = await Promise.allSettled(
    bitcoinTargets.map((target) =>
      deleteAllKeySecrets(target.id, target.keyCount)
    )
  )
  const failedBitcoinAccounts: BitcoinWipeTarget[] = []
  for (const [index, result] of keyResults.entries()) {
    if (result.status === 'rejected') {
      hadWipeFailure = true
      failedBitcoinAccounts.push(bitcoinTargets[index])
    }
  }

  const nostrIdentityNpubs = [
    ...new Set([
      ...previousRetry.nostrIdentityNpubs,
      ...identities.map((identity) => identity.npub)
    ])
  ]
  const nostrAccountIds = [
    ...new Set([
      ...previousRetry.nostrAccountIds,
      ...accounts.map((account) => account.id)
    ])
  ]
  let failedNostrIdentityNpubs = nostrIdentityNpubs
  let failedNostrAccountIds = nostrAccountIds
  try {
    const nostrWipeResult = await deleteAllNostrSecretsForWipe(
      nostrIdentityNpubs,
      nostrAccountIds
    )
    failedNostrIdentityNpubs = nostrWipeResult.failedIdentityNpubs
    failedNostrAccountIds = nostrWipeResult.failedAccountIds
    if (
      failedNostrIdentityNpubs.length > 0 ||
      failedNostrAccountIds.length > 0
    ) {
      hadWipeFailure = true
    }
  } catch {
    hadWipeFailure = true
  }

  for (const npub of nostrIdentityNpubs) {
    try {
      deleteChatMessagesForIdentity(npub)
    } catch {
      hadWipeFailure = true
    }
  }

  const [lndWiped, rpcWiped] = await Promise.all([
    deleteLndSecretsForWipe(),
    deleteAllRpcCredentialsForWipe()
  ])
  if (!lndWiped || !rpcWiped) {
    hadWipeFailure = true
  }

  const { accounts: ecashAccounts } = useEcashStore.getState()
  const ecashTargetIds = [
    ...new Set([
      ...previousRetry.ecashAccountIds,
      ...ecashAccounts.map((account) => account.id)
    ])
  ]
  const ecashResults = await Promise.allSettled(
    ecashTargetIds.map((id) => deleteEcashMnemonic(id))
  )
  const failedEcashAccountIds: string[] = []
  for (const [index, result] of ecashResults.entries()) {
    if (result.status === 'rejected') {
      hadWipeFailure = true
      failedEcashAccountIds.push(ecashTargetIds[index])
    }
  }

  const { accounts: arkAccounts } = useArkStore.getState()
  const arkTargetIds = [
    ...new Set([
      ...previousRetry.arkAccountIds,
      ...arkAccounts.map((account) => account.id)
    ])
  ]
  const arkResults = await Promise.all(
    arkTargetIds.map(async (id) => {
      const [mnemonicResult, datadirResult] = await Promise.allSettled([
        deleteArkMnemonic(id),
        deleteArkDatadir(id)
      ])
      return (
        mnemonicResult.status === 'fulfilled' &&
        datadirResult.status === 'fulfilled'
      )
    })
  )
  const failedArkAccountIds: string[] = []
  for (const [index, succeeded] of arkResults.entries()) {
    if (!succeeded) {
      hadWipeFailure = true
      failedArkAccountIds.push(arkTargetIds[index])
    }
  }

  if (
    !writePendingWipeRetry({
      arkAccountIds: failedArkAccountIds,
      bitcoinAccounts: failedBitcoinAccounts,
      ecashAccountIds: failedEcashAccountIds,
      nostrAccountIds: failedNostrAccountIds,
      nostrIdentityNpubs: failedNostrIdentityNpubs
    })
  ) {
    hadWipeFailure = true
  }

  const { deleteAccounts, deleteTags } = useAccountsStore.getState()
  await deleteAccounts()
  deleteTags()
  useWalletsStore.getState().deleteWallets()
  useEcashStore.getState().clearAllData()
  useEcashAccountBuilderStore.getState().clearAccount()
  useArkStore.getState().clearAllData()
  useArkSwapsStore.getState().clearAllData()
  useArkExitClaimsStore.getState().clearAllData()
  usePayjoinSessionsStore.getState().clearAll()
  useTransactionBuilderStore.getState().clearAllData()
  await useNostrIdentityStore.getState().clearAll()
  useNostrIdentityDraftStore.getState().clearDraft()
  useWifSweepDraftStore.getState().clearDraft()
  useNostrStore.getState().clearAllNostrState()
  useNostrChatSettingsStore.getState().clearAll()
  if (!wipeSqliteDataOutsideAccounts()) {
    hadWipeFailure = true
  }
  useLightningStore.getState().clearConfig()
  clearNostrFollowCaches()
  if (!clearNetworkLog()) {
    hadWipeFailure = true
  }
  try {
    wipeDevConsoleLog()
  } catch {
    /* best-effort: continue wiping remaining data */
  }

  const fileResults = await Promise.allSettled([
    deleteAllWalletDbs(),
    deleteCopiedFiles()
  ])
  if (fileResults.some((result) => result.status === 'rejected')) {
    hadWipeFailure = true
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
