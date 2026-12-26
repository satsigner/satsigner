import {
  BACKUP_KEY_MISSING_DATA_ERROR,
  RESTORE_ROLLBACK_ATTEMPTS
} from '@/constants/backup'
import { insertLockedAccount } from '@/db/mutations/accounts'
import {
  deleteArkMnemonic,
  deleteEcashMnemonic,
  storeArkMnemonic,
  storeEcashMnemonic,
  storeKeySecret
} from '@/storage/encrypted'
import { useAccountsStore } from '@/store/accounts'
import { useArkStore } from '@/store/ark'
import { useArkExitClaimsStore } from '@/store/arkExitClaims'
import { useArkSwapsStore } from '@/store/arkSwaps'
import { useAuthStore } from '@/store/auth'
import { useBlockchainStore } from '@/store/blockchain'
import { useEcashStore } from '@/store/ecash'
import { useLightningStore } from '@/store/lightning'
import { useNostrStore } from '@/store/nostr'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { useSettingsStore } from '@/store/settings'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { useWalletsStore } from '@/store/wallets'
import { WordListNameSchema } from '@/types/bips/39'
import type { Label } from '@/types/bips/329'
import type { Account, Key, LockedSecretEnvelope } from '@/types/models/Account'
import { LockedSecretEnvelopeSchema } from '@/types/models/Account'
import type {
  EcashAccount,
  EcashKeysetCounter,
  EcashMint,
  EcashProof,
  EcashTransaction,
  MeltQuote,
  MintQuote
} from '@/types/models/Ecash'
import type {
  LNDChannel,
  LNDConfig,
  LNDNodeInfo
} from '@/types/models/Lightning'
import type { NostrAccount, NostrIdentity } from '@/types/models/Nostr'
import { ConfigSchema, ServerSchema } from '@/types/settings/blockchain'
import {
  cancelAllAccountSyncs,
  settleCancelledSyncStatuses
} from '@/utils/accountSyncRuns'
import { createLockedAccountStub } from '@/utils/accountVaultData'
import {
  deleteLeftoverArkDatadirs,
  prepareArkMnemonics,
  releaseArkWalletsForRestore,
  restoreArkLabelsFromBackup,
  restoreArkStoreFromBackup
} from '@/utils/arkBackup'
import type { ArkBackupSection } from '@/utils/arkBackup'
import { isStringArray } from '@/utils/array'
import { parseLabelRecord } from '@/utils/bip329'
import {
  BLOCKCHAIN_BACKUP_NETWORKS,
  restoreBlockchainFromBackup
} from '@/utils/blockchainBackup'
import type { BlockchainBackup } from '@/utils/blockchainBackup'
import { aesEncrypt, randomIv } from '@/utils/crypto'
import {
  hasBackupKeySecret,
  isLockedBackupKey,
  secretFromBackupKey
} from '@/utils/keyBackup'
import type { BackupKeySecret } from '@/utils/keyBackup'
import { restoreLightningFromBackup } from '@/utils/lightningBackup'
import { resetInstance as resetNostrSync } from '@/utils/nostrSyncService'
import { isRecord } from '@/utils/object'
import { findDescriptorAddress } from '@/utils/parse'
import { getPin } from '@/utils/pin'
import {
  rollbackPersistedState,
  snapshotPersistedState
} from '@/utils/restoreRollback'
import type { PersistedSnapshot, RestoredIds } from '@/utils/restoreRollback'
import { getRestoredPublicServer } from '@/utils/serverPrivacy'
import { createWatchedAddress } from '@/utils/watchedAddresses'

type BackupKey = Key & BackupKeySecret
type BackupAccount = {
  birthdayDate?: string
  createdAt?: string
  excludedUtxoOutpoints?: string[]
  id: string
  keys: BackupKey[]
  keysRequired?: number
  labels?: Record<string, Label>
  lockedData?: LockedSecretEnvelope
  name: string
  network: Account['network']
  nostr?: NostrAccount
  policyType: Account['policyType']
  rpcLastBlockHash?: string
  summary?: Account['summary']
}
type BackupData = {
  accounts: BackupAccount[]
  ark?: ArkBackupSection
  ecash?: {
    accounts?: EcashAccount[]
    activeAccountId?: string | null
    counters?: Record<string, EcashKeysetCounter[]>
    mints?: Record<string, EcashMint[]>
    mnemonics?: Record<string, string | null>
    proofs?: Record<string, EcashProof[]>
    quotes?: Record<string, { melt: MeltQuote[]; mint: MintQuote[] }>
    transactions?: Record<string, EcashTransaction[]>
  }
  lightning?: {
    channels?: LNDChannel[]
    config?: LNDConfig | null
    isConnected?: boolean
    lastSync?: string | null
    nodeInfo?: LNDNodeInfo | null
  }
  lnd?: LNDConfig | null
  // Sync cursors and dedupe state are never restored: restored cursors would
  // skip events the restored device has not processed yet.
  nostr?: {
    members?: Record<string, { color: string; npub: string }[]>
    profiles?: Record<string, { displayName?: string; picture?: string }>
    trustedDevices?: Record<string, string[]>
  }
  nostrIdentities?: {
    activeIdentityNpub: string | null
    identities: NostrIdentity[]
    relays: string[]
  }
  serverSettings?: BlockchainBackup
  settings: {
    currencyUnit: string
    mnemonicWordList: string
    useZeroPadding: boolean
  }
  version: number
}

type PreparedKey = {
  accountId: string
  index: number
  iv: string
  secret: string
}

type PreparedMnemonic = {
  accountId: string
  mnemonic: string
}

type PreparedRestore = {
  accounts: Account[]
  arkMnemonics: PreparedMnemonic[]
  ecashMnemonics: PreparedMnemonic[]
  keys: PreparedKey[]
  lockedAccountData: Record<string, string>
}

type StoreSnapshot = {
  accounts: ReturnType<typeof useAccountsStore.getState>
  ark: ReturnType<typeof useArkStore.getState>
  arkExitClaims: ReturnType<typeof useArkExitClaimsStore.getState>
  arkSwaps: ReturnType<typeof useArkSwapsStore.getState>
  blockchain: ReturnType<typeof useBlockchainStore.getState>
  ecash: ReturnType<typeof useEcashStore.getState>
  lightning: ReturnType<typeof useLightningStore.getState>
  nostr: ReturnType<typeof useNostrStore.getState>
  nostrIdentity: ReturnType<typeof useNostrIdentityStore.getState>
  settings: ReturnType<typeof useSettingsStore.getState>
  transactionBuilder: ReturnType<typeof useTransactionBuilderStore.getState>
  wallets: ReturnType<typeof useWalletsStore.getState>
}

export type RecoverResult =
  | { success: false; error: string; rollbackIncomplete?: true }
  | { success: true }

function parseBackupDate(v: string | number | Date | null | undefined): Date {
  if (v === null || v === undefined) {
    return new Date()
  }
  return new Date(v)
}

/**
 * Account labels from a backup, keyed by ref. JSON turned each `time` into a
 * string, so labels are read back into Labels before the restore writes
 * anything; labels that cannot be read are dropped.
 */
function restoreBackupLabels(
  labels: Record<string, unknown> | undefined
): Record<string, Label> {
  const restored = Object.values(labels ?? {})
    .map(parseLabelRecord)
    .filter((label) => label !== null)
  return Object.fromEntries(restored.map((label) => [label.ref, label]))
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message
  }
  if (typeof err === 'string') {
    return err
  }
  return 'Unknown error'
}

function validateBackup(
  decrypted: string
): { ok: false; error: string } | { ok: true; value: BackupData } {
  try {
    const parsed: unknown = JSON.parse(decrypted)
    assertBackupData(parsed)
    return { ok: true, value: parsed }
  } catch (error) {
    return { error: errorMessage(error), ok: false }
  }
}

/**
 * Throws with the reason a parsed backup payload cannot be restored. Restore
 * needs every account to carry a keys array whose keys hold seed data, and
 * the lightning and server settings to be valid when present.
 */
function assertBackupData(value: unknown): asserts value is BackupData {
  if (!isRecord(value)) {
    throw new Error('Backup payload is not an object')
  }
  if (!Array.isArray(value.accounts)) {
    throw new TypeError('Backup missing accounts array')
  }
  const seenAccountIds = new Set<string>()
  for (const acc of value.accounts) {
    if (!isRecord(acc) || !Array.isArray(acc.keys)) {
      throw new Error('Backup account missing keys array')
    }
    if (typeof acc.id !== 'string' || acc.id.length === 0) {
      throw new Error('Backup account missing valid id')
    }
    if (seenAccountIds.has(acc.id)) {
      throw new Error('Backup contains duplicate account id')
    }
    seenAccountIds.add(acc.id)
    const seenKeyIndexes = new Set<number>()
    for (const key of acc.keys) {
      if (!hasSeedData(key)) {
        throw new Error(BACKUP_KEY_MISSING_DATA_ERROR)
      }
      if (
        !isRecord(key) ||
        typeof key.index !== 'number' ||
        !Number.isInteger(key.index) ||
        key.index < 0
      ) {
        throw new Error('Backup key missing valid index')
      }
      if (seenKeyIndexes.has(key.index)) {
        throw new Error('Backup account contains duplicate key index')
      }
      seenKeyIndexes.add(key.index)
    }
  }
  const lightningConfig = isRecord(value.lightning)
    ? value.lightning.config
    : undefined
  if (
    !isOptionalLndConfig(value.lnd) ||
    !isOptionalLndConfig(lightningConfig)
  ) {
    throw new Error('Backup lightning config is invalid')
  }
  if (value.serverSettings && !isBlockchainBackup(value.serverSettings)) {
    throw new Error('Backup server settings are invalid')
  }
  if (
    value.nostrIdentities !== undefined &&
    !isNostrIdentitiesBackup(value.nostrIdentities)
  ) {
    throw new Error('Backup nostr identities are invalid')
  }
  if (value.ecash !== undefined && !isEcashBackup(value.ecash)) {
    throw new Error('Backup ecash data is invalid')
  }
  if (value.ark !== undefined && !isArkBackup(value.ark)) {
    throw new Error('Backup ark data is invalid')
  }
}

function isNostrIdentitiesBackup(value: unknown): boolean {
  if (!isRecord(value)) {
    return false
  }
  if (!Array.isArray(value.identities)) {
    return false
  }
  for (const identity of value.identities) {
    if (
      !isRecord(identity) ||
      typeof identity.npub !== 'string' ||
      identity.npub.length === 0
    ) {
      return false
    }
  }
  if (
    value.activeIdentityNpub !== null &&
    value.activeIdentityNpub !== undefined &&
    typeof value.activeIdentityNpub !== 'string'
  ) {
    return false
  }
  return isStringArray(value.relays)
}

function isEcashBackup(value: unknown): boolean {
  if (!isRecord(value)) {
    return false
  }
  if (value.accounts !== undefined && !Array.isArray(value.accounts)) {
    return false
  }
  if (value.mnemonics !== undefined) {
    if (!isRecord(value.mnemonics)) {
      return false
    }
    for (const mnemonic of Object.values(value.mnemonics)) {
      if (
        mnemonic !== undefined &&
        mnemonic !== null &&
        typeof mnemonic !== 'string'
      ) {
        return false
      }
    }
  }
  return true
}

function isArkBackup(value: unknown): boolean {
  if (!isRecord(value)) {
    return false
  }
  if (value.accounts !== undefined) {
    if (!Array.isArray(value.accounts)) {
      return false
    }
    for (const account of value.accounts) {
      if (
        !isRecord(account) ||
        typeof account.id !== 'string' ||
        account.id.length === 0
      ) {
        return false
      }
    }
  }
  if (value.mnemonics !== undefined && !isRecord(value.mnemonics)) {
    return false
  }
  return true
}

function hasSeedData(key: unknown): boolean {
  return isRecord(key) && hasBackupKeySecret(key)
}

function isOptionalLndConfig(value: unknown): boolean {
  return value === undefined || value === null || isLndConfig(value)
}

function isLndConfig(value: unknown): value is LNDConfig {
  return (
    isRecord(value) &&
    typeof value.cert === 'string' &&
    typeof value.macaroon === 'string' &&
    typeof value.url === 'string'
  )
}

function isBlockchainBackup(value: unknown): value is BlockchainBackup {
  if (!isRecord(value) || !isRecord(value.configs)) {
    return false
  }
  if (!isRecord(value.configsMempool)) {
    return false
  }
  if (
    typeof value.selectedNetwork !== 'string' ||
    (value.selectedNetwork !== 'bitcoin' &&
      value.selectedNetwork !== 'testnet' &&
      value.selectedNetwork !== 'signet')
  ) {
    return false
  }
  if (!Array.isArray(value.customServers)) {
    return false
  }
  for (const network of BLOCKCHAIN_BACKUP_NETWORKS) {
    const mempool = value.configsMempool[network]
    if (mempool !== undefined && typeof mempool !== 'string') {
      return false
    }
    const entry = value.configs[network]
    if (entry === undefined) {
      continue
    }
    if (!isRecord(entry)) {
      return false
    }
    if (!ConfigSchema.safeParse(entry.config).success) {
      return false
    }
    if (!ServerSchema.safeParse(entry.server).success) {
      return false
    }
  }
  for (const server of value.customServers) {
    if (!ServerSchema.safeParse(server).success) {
      return false
    }
  }
  return true
}

/** A watch-only account knows its addresses before its first sync. */
function restoreWatchedAddresses(keys: BackupKey[]) {
  return keys.flatMap(({ creationType, externalDescriptor }) => {
    const address =
      creationType === 'importAddress'
        ? findDescriptorAddress(externalDescriptor)
        : undefined
    return address ? [createWatchedAddress(address)] : []
  })
}

async function prepareRestore(
  data: BackupData,
  pin: string
): Promise<PreparedRestore> {
  const accounts: Account[] = []
  const keys: PreparedKey[] = []
  const lockedAccountData: Record<string, string> = {}
  for (const [accountDisplayIndex, acc] of data.accounts.entries()) {
    const accountKeys: Key[] = []
    for (const k of acc.keys) {
      const secretObj = secretFromBackupKey(k)
      if (secretObj === undefined) {
        throw new Error('Key missing seed data')
      }
      const iv = randomIv()
      const secret = await aesEncrypt(JSON.stringify(secretObj), pin, iv)
      keys.push({ accountId: acc.id, index: k.index, iv, secret })
      accountKeys.push({
        creationType: k.creationType,
        derivationPath: k.derivationPath,
        fingerprint: k.fingerprint,
        index: k.index,
        iv,
        mnemonicWordCount: k.mnemonicWordCount,
        mnemonicWordList: k.mnemonicWordList,
        name: k.name,
        scriptVersion: k.scriptVersion,
        secret
      })
    }
    const defaultNostr: NostrAccount = {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      deviceNpub: '',
      deviceNsec: '',
      dms: [],
      lastUpdated: new Date(),
      relays: [],
      syncStart: new Date(),
      trustedMemberDevices: []
    }
    const nostr: NostrAccount = acc.nostr
      ? {
          ...defaultNostr,
          ...acc.nostr,
          lastUpdated: parseBackupDate(acc.nostr.lastUpdated),
          syncStart: parseBackupDate(acc.nostr.syncStart)
        }
      : defaultNostr
    const lockedDataParsed = acc.lockedData
      ? LockedSecretEnvelopeSchema.safeParse(acc.lockedData)
      : null
    const isProtected =
      acc.keys.some(isLockedBackupKey) ||
      Boolean(lockedDataParsed && lockedDataParsed.success)

    if (isProtected && lockedDataParsed?.success) {
      lockedAccountData[acc.id] = JSON.stringify(lockedDataParsed.data)
      accounts.push(
        createLockedAccountStub({
          createdAt:
            typeof acc.createdAt === 'string'
              ? new Date(acc.createdAt)
              : new Date(),
          displayIndex: accountDisplayIndex,
          id: acc.id,
          name: acc.name,
          network: acc.network
        })
      )
      continue
    }

    const addresses = restoreWatchedAddresses(acc.keys)

    accounts.push({
      addresses,
      birthdayDate: acc.birthdayDate ? new Date(acc.birthdayDate) : undefined,
      createdAt:
        typeof acc.createdAt === 'string'
          ? new Date(acc.createdAt)
          : new Date(),
      displayIndex: accountDisplayIndex,
      excludedUtxoOutpoints: acc.excludedUtxoOutpoints ?? [],
      id: acc.id,
      keyCount: acc.keys.length,
      keys: accountKeys,
      keysRequired:
        acc.policyType === 'singlesig'
          ? 1
          : (acc.keysRequired ?? acc.keys.length),
      labels: restoreBackupLabels(acc.labels),
      name: acc.name,
      network: acc.network,
      nostr,
      passwordProtected: isProtected,
      policyType: acc.policyType,
      rpcLastBlockHash: acc.rpcLastBlockHash,
      summary: {
        balance: 0,
        numberOfAddresses: addresses.length,
        numberOfTransactions: 0,
        numberOfUtxos: 0,
        satsInMempool: 0
      },
      syncProgress: { tasksDone: 0, totalTasks: 0 },
      syncStatus: 'unsynced',
      transactions: [],
      utxos: []
    })
  }
  const ecashMnemonics: PreparedMnemonic[] = data.ecash?.mnemonics
    ? Object.entries(data.ecash.mnemonics)
        .filter(
          (entry): entry is [string, string] =>
            typeof entry[1] === 'string' && entry[1].length > 0
        )
        .map(([accountId, mnemonic]) => ({ accountId, mnemonic }))
    : []
  const arkMnemonics = prepareArkMnemonics(data.ark?.mnemonics)
  return { accounts, arkMnemonics, ecashMnemonics, keys, lockedAccountData }
}

function snapshotStores(): StoreSnapshot {
  return {
    accounts: useAccountsStore.getState(),
    ark: useArkStore.getState(),
    arkExitClaims: useArkExitClaimsStore.getState(),
    arkSwaps: useArkSwapsStore.getState(),
    blockchain: useBlockchainStore.getState(),
    ecash: useEcashStore.getState(),
    lightning: useLightningStore.getState(),
    nostr: useNostrStore.getState(),
    nostrIdentity: useNostrIdentityStore.getState(),
    settings: useSettingsStore.getState(),
    transactionBuilder: useTransactionBuilderStore.getState(),
    wallets: useWalletsStore.getState()
  }
}

function rollbackStores(snap: StoreSnapshot): void {
  useAccountsStore.setState(snap.accounts, true)
  useArkStore.setState(snap.ark, true)
  useArkExitClaimsStore.setState(snap.arkExitClaims, true)
  useArkSwapsStore.setState(snap.arkSwaps, true)
  useBlockchainStore.setState(snap.blockchain, true)
  useEcashStore.setState(snap.ecash, true)
  useLightningStore.setState(snap.lightning, true)
  useNostrStore.setState(snap.nostr, true)
  useNostrIdentityStore.setState(snap.nostrIdentity, true)
  useSettingsStore.setState(snap.settings, true)
  useTransactionBuilderStore.setState(snap.transactionBuilder, true)
  useWalletsStore.setState(snap.wallets, true)
}

function arkAccountIdsFromBackup(data: BackupData): string[] {
  return data.ark?.accounts?.map((account) => account.id) ?? []
}

function nostrIdentityNpubsFromBackup(data: BackupData): string[] {
  return data.nostrIdentities?.identities.map((identity) => identity.npub) ?? []
}

async function replaceAccounts(
  restoredAccounts: Account[],
  lockedAccountData: Record<string, string>
): Promise<void> {
  const accountsStore = useAccountsStore.getState()
  await accountsStore.deleteAccounts()
  useWalletsStore.getState().deleteWallets()
  for (const account of restoredAccounts) {
    const lockedJson = lockedAccountData[account.id]
    if (account.passwordProtected && lockedJson) {
      insertLockedAccount(account, lockedJson)
      useAccountsStore.setState((state) => {
        state.accounts.push(account)
      })
    } else {
      accountsStore.addAccount(account)
    }
  }
}

async function applyStoreRestore(data: BackupData): Promise<void> {
  useTransactionBuilderStore.getState().clearAllData()
  useNostrStore.getState().clearAllNostrState()
  useEcashStore.getState().clearAllData()
  if (data.nostr) {
    useNostrStore.setState({
      lastDataExchangeEOSE: {},
      lastProtocolEOSE: {},
      members: data.nostr.members ?? {},
      profiles: data.nostr.profiles ?? {},
      syncStatus: {},
      syncingAccounts: {},
      transactionToShare: null,
      trustedDevices: data.nostr.trustedDevices ?? {}
    })
  }
  if (data.ecash) {
    useEcashStore.setState({
      accounts: data.ecash.accounts ?? [],
      activeAccountId: data.ecash.activeAccountId ?? null,
      counters: data.ecash.counters ?? {},
      mints: data.ecash.mints ?? {},
      proofs: data.ecash.proofs ?? {},
      quotes: data.ecash.quotes ?? {},
      transactions: data.ecash.transactions ?? {}
    })
  }
  if (data.settings) {
    const cur = useSettingsStore.getState()
    if (
      data.settings.currencyUnit === 'sats' ||
      data.settings.currencyUnit === 'btc'
    ) {
      cur.setCurrencyUnit(data.settings.currencyUnit)
    }
    const mnemonicWordList = WordListNameSchema.safeParse(
      data.settings.mnemonicWordList
    )
    if (mnemonicWordList.success) {
      cur.setMnemonicWordList(mnemonicWordList.data)
    }
    if (typeof data.settings.useZeroPadding === 'boolean') {
      cur.setUseZeroPadding(data.settings.useZeroPadding)
    }
  }
  restoreLightningFromBackup(data)
  await useNostrIdentityStore.getState().clearAll()
  if (data.nostrIdentities) {
    for (const identity of data.nostrIdentities.identities) {
      useNostrIdentityStore.getState().addIdentity(identity)
    }
    useNostrIdentityStore
      .getState()
      .setActiveIdentity(data.nostrIdentities.activeIdentityNpub)
    useNostrIdentityStore.getState().setRelays(data.nostrIdentities.relays)
  }
  restoreArkStoreFromBackup(data.ark)
  if (data.serverSettings) {
    restoreBlockchainFromBackup(data.serverSettings)
  }
}

async function writeKeychain(prepared: PreparedRestore): Promise<void> {
  for (const k of prepared.keys) {
    await storeKeySecret(k.accountId, k.index, k.secret, k.iv)
  }
  await Promise.all([
    ...prepared.ecashMnemonics.map((m) =>
      storeEcashMnemonic(m.accountId, m.mnemonic)
    ),
    ...prepared.arkMnemonics.map((m) =>
      storeArkMnemonic(m.accountId, m.mnemonic)
    )
  ])
}

/**
 * Removes secrets and Ark data of accounts the backup does not contain. These
 * deletions cannot be undone, so they run only after the restore succeeded.
 * Best effort: a leftover entry is harmless next to a failed restore.
 */
async function removeLeftovers(
  prepared: PreparedRestore,
  existingEcashAccountIds: string[],
  leftoverArkAccountIds: string[]
): Promise<void> {
  const restoredEcashIds = new Set(
    prepared.ecashMnemonics.map((m) => m.accountId)
  )
  const leftoverEcashIds = existingEcashAccountIds.filter(
    (id) => !restoredEcashIds.has(id)
  )
  await Promise.allSettled([
    ...leftoverEcashIds.map((id) => deleteEcashMnemonic(id)),
    ...leftoverArkAccountIds.map((id) => deleteArkMnemonic(id)),
    deleteLeftoverArkDatadirs(leftoverArkAccountIds)
  ])
}

async function rollbackWithRetries(
  snapshot: PersistedSnapshot,
  restored: RestoredIds,
  attemptsLeft: number
): Promise<boolean> {
  const rolledBack = await rollbackPersistedState(snapshot, restored).then(
    () => true,
    () => false
  )
  if (rolledBack || attemptsLeft <= 1) {
    return rolledBack
  }
  return rollbackWithRetries(snapshot, restored, attemptsLeft - 1)
}

async function snapshotBeforeRestore(
  existingArkAccountIds: string[],
  existingEcashAccountIds: string[]
): Promise<{ snapshot: PersistedSnapshot } | { error: string }> {
  try {
    const snapshot = await snapshotPersistedState({
      arkAccountIds: existingArkAccountIds,
      ecashAccountIds: existingEcashAccountIds
    })
    return { snapshot }
  } catch (error) {
    return { error: errorMessage(error) }
  }
}

/**
 * Wallets must not sync with a public server the backup switched to before
 * the user has seen what it can learn about them.
 */
function holdSyncOnRestoredPublicServer(
  before: StoreSnapshot['blockchain'],
  restoredAccounts: Account[]
) {
  const after = useBlockchainStore.getState()
  const activeBefore = before.configs[before.selectedNetwork]?.server
  const activeAfter = after.configs[after.selectedNetwork]?.server
  if (activeBefore && activeAfter) {
    const activeRestoredPublic = getRestoredPublicServer(
      activeBefore,
      activeAfter
    )
    if (activeRestoredPublic) {
      useAuthStore
        .getState()
        .setRestoredPublicServerName(activeRestoredPublic.name)
      return
    }
  }
  const networksToCheck = new Set<Account['network']>([
    after.selectedNetwork,
    ...restoredAccounts.map((account) => account.network)
  ])
  for (const network of networksToCheck) {
    const beforeServer = before.configs[network]?.server
    const afterServer = after.configs[network]?.server
    if (!beforeServer || !afterServer) {
      continue
    }
    const restoredPublicServer = getRestoredPublicServer(
      beforeServer,
      afterServer
    )
    if (restoredPublicServer) {
      useAuthStore
        .getState()
        .setRestoredPublicServerName(restoredPublicServer.name)
      return
    }
  }
}

/**
 * Overwrites app data with the decrypted backup. Call after PIN unlock when
 * pendingRecoverData is set. Uses stored PIN from secure storage.
 *
 * Order: validate → encrypt secrets in memory → snapshot the stores and the
 * persisted accounts and secrets → replace accounts → apply stores → hold
 * sync on a restored public server → write keychain → release Ark wallets →
 * restore Ark labels. A failure there rolls back both the stores and what is
 * on disk (SQLite accounts, key and nostr secrets, mnemonics). Deleting
 * leftover secrets and Ark datadirs, which cannot be undone, runs only once
 * everything else succeeded.
 */
export async function performRecoverOverwrite(
  decrypted: string
): Promise<RecoverResult> {
  let pin = ''
  try {
    pin = await getPin()
  } catch {
    return { error: 'PIN unavailable', success: false }
  }
  if (!pin) {
    return { error: 'PIN unavailable', success: false }
  }

  const validation = validateBackup(decrypted)
  if (!validation.ok) {
    return { error: validation.error, success: false }
  }
  const data = validation.value

  let prepared: PreparedRestore
  try {
    prepared = await prepareRestore(data, pin)
  } catch (error) {
    return { error: errorMessage(error), success: false }
  }

  const existingEcashAccountIds = useEcashStore
    .getState()
    .accounts.map((a) => a.id)
  const existingArkAccounts = useArkStore.getState().accounts
  const existingArkAccountIds = existingArkAccounts.map((account) => account.id)
  const restoredArkAccountIds = arkAccountIdsFromBackup(data)
  const restoredArkIds = new Set(restoredArkAccountIds)
  const leftoverArkAccountIds = existingArkAccountIds.filter(
    (id) => !restoredArkIds.has(id)
  )
  const snapshot = snapshotStores()
  const previousRestoredPublicServerName =
    useAuthStore.getState().restoredPublicServerName
  const persisted = await snapshotBeforeRestore(
    existingArkAccountIds,
    existingEcashAccountIds
  )
  if ('error' in persisted) {
    // Nothing has changed yet; without a snapshot there is no safe rollback.
    return { error: persisted.error, success: false }
  }
  // Running subscriptions must be closed before their accounts are replaced.
  await resetNostrSync()
  // So must queued and running wallet syncs: one would write the old
  // wallet's history over a restored account with the same id.
  cancelAllAccountSyncs()

  try {
    await replaceAccounts(prepared.accounts, prepared.lockedAccountData)
    await applyStoreRestore(data)
    holdSyncOnRestoredPublicServer(snapshot.blockchain, prepared.accounts)
    await writeKeychain(prepared)
    releaseArkWalletsForRestore(existingArkAccounts)
    restoreArkLabelsFromBackup(
      data.ark?.labels,
      leftoverArkAccountIds,
      restoredArkAccountIds
    )
  } catch (error) {
    const rolledBack = await rollbackWithRetries(
      persisted.snapshot,
      {
        arkAccountIds: prepared.arkMnemonics.map((m) => m.accountId),
        ecashAccountIds: prepared.ecashMnemonics.map((m) => m.accountId),
        nostrIdentityNpubs: nostrIdentityNpubsFromBackup(data),
        restoredAccounts: prepared.accounts.map((account) => ({
          id: account.id,
          keyIndexes: account.keys.map((key) => key.index)
        }))
      },
      RESTORE_ROLLBACK_ATTEMPTS
    )
    rollbackStores(snapshot)
    useAuthStore
      .getState()
      .setRestoredPublicServerName(previousRestoredPublicServerName)
    // The snapshot predates the cancel above, so it can hold the 'syncing' or
    // 'queued' status of a sync that no longer runs.
    settleCancelledSyncStatuses()
    if (!rolledBack) {
      return {
        error: errorMessage(error),
        rollbackIncomplete: true,
        success: false
      }
    }
    return { error: errorMessage(error), success: false }
  }

  await removeLeftovers(
    prepared,
    existingEcashAccountIds,
    leftoverArkAccountIds
  )
  return { success: true }
}
