import type { BdkWallet } from 'react-native-bdk-sdk'
import { toast } from 'sonner-native'

import { readAddressActivity } from '@/api/addressActivity'
import { supportsPartialScriptSync, syncWallet } from '@/api/bdk'
import { getWalletOverview, revealKnownAddresses } from '@/api/bdkWalletMappers'
import { syncWithCoreWallet } from '@/api/coreWalletSync'
import { ElectrumUnreachableError } from '@/api/electrumReachability'
import BitcoinRpc from '@/api/rpc'
import {
  CORE_NODE_WAIT_HEARTBEAT_MS,
  SUPERSEDED_SYNC_WAIT_TIMEOUT_MS,
  SYNC_CANCELLED_ERROR,
  SYNC_PRICE_LOOKUP_TIMEOUT_MS
} from '@/constants/sync'
import { markServerConnectionFailed } from '@/hooks/useVerifyConnection'
import { t } from '@/locales'
import { SyncTimeoutError } from '@/services/syncQueue'
import type { SyncTaskControls } from '@/services/syncQueue'
import {
  clearAccountStatusHashCache,
  getAccountStatusHashCache,
  mergeAccountStatusHashCache
} from '@/storage/electrumStatusCache'
import type { StatusHashMap } from '@/storage/electrumStatusCache'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { usePriceStore } from '@/store/price'
import type { Account, SyncProgress } from '@/types/models/Account'
import type { Prices } from '@/types/models/Blockchain'
import type { Config, Server } from '@/types/settings/blockchain'
import { updateAccountObjectLabels } from '@/utils/account'
import {
  getSyncStallTimeoutMs,
  hasWalletLostAccountHistory,
  shouldFullScan
} from '@/utils/accountSync'
import {
  cancelAccountSync,
  hasCurrentSyncRun,
  isCoreNodeBusy,
  runExclusiveOnCoreNode,
  settleCancelledSyncStatus,
  trackAccountSyncWork,
  waitForAccountSyncWork,
  walletSyncQueue,
  writeSyncStatus
} from '@/utils/accountSyncRuns'
import { walletForServerChain } from '@/utils/accountWallets'
import { appNetworkToBdkNetwork } from '@/utils/bitcoin'
import { formatTimestamp } from '@/utils/format'
import { parseAccountAddressesDetails } from '@/utils/parse'
import {
  canQuickCheck,
  getPartialSyncTarget,
  getQuickCheckAddresses,
  hasActivityChanged
} from '@/utils/quickCheck'
import { resolveHistoricalPrices } from '@/utils/resolveHistoricalPrices'
import { isSameServerEndpoint } from '@/utils/server'
import { reportSyncFailure } from '@/utils/syncFailureToasts'
import type { SyncErrorReporter } from '@/utils/syncFailureToasts'
import { withTimeout } from '@/utils/time'
import { reconcileTransactions, withFirstSeenTimes } from '@/utils/transaction'

type WalletSyncParams = Pick<
  ReturnType<typeof useAccountsStore.getState>,
  'setSyncProgress' | 'setSyncStatus'
> &
  Pick<
    ReturnType<typeof useBlockchainStore.getState>,
    'lastKnownBlockHeight' | 'setLastKnownBlockHeight'
  > & {
    config: Config
    controls: SyncTaskControls
    forceFullScan: boolean
    latest: Account
    server: Server
    skipQuickCheck: boolean
    wallet: BdkWallet
  }

type QuickCheckParams = Pick<
  WalletSyncParams,
  'config' | 'controls' | 'latest' | 'server'
> & {
  setSyncProgress: (id: string, progress: SyncProgress) => void
}

type QuickCheckResult = {
  /** Freshly observed Electrum status hashes to persist once sync succeeds. */
  observedStatusHashes: StatusHashMap
  /** Account marked synced when nothing changed, or null when a BDK sync is needed. */
  unchangedAccount: Account | null
}

/**
 * Asks the server only about addresses that can change if none is reused.
 * Resolves with `unchangedAccount` when nothing changed, or null when a real
 * sync is needed. A failed check also returns null: the sync then runs and
 * reports the server problem itself.
 */
async function quickCheckAccount({
  config,
  controls,
  latest,
  server,
  setSyncProgress
}: QuickCheckParams): Promise<QuickCheckResult> {
  const addresses = getQuickCheckAddresses(latest, config.stopGap)
  setSyncProgress(latest.id, {
    scope: 'quick',
    tasksDone: 0,
    totalTasks: addresses.length,
    unit: 'addresses'
  })
  const cachedStatusHashes =
    server.backend === 'electrum'
      ? getAccountStatusHashCache(latest.id, server.url)
      : undefined
  let observedStatusHashes: StatusHashMap = {}
  try {
    const activity = await readAddressActivity(server, addresses, {
      cachedStatusHashes,
      onProgress: (tasksDone, totalTasks) =>
        setSyncProgress(latest.id, {
          scope: 'quick',
          tasksDone,
          totalTasks,
          unit: 'addresses'
        }),
      onStatusHashes: (hashes) => {
        observedStatusHashes = hashes
      },
      signal: controls.signal
    })
    if (controls.signal.aborted || hasActivityChanged(latest, activity)) {
      return { observedStatusHashes, unchangedAccount: null }
    }
  } catch {
    return { observedStatusHashes: {}, unchangedAccount: null }
  }
  if (
    server.backend === 'electrum' &&
    Object.keys(observedStatusHashes).length > 0
  ) {
    mergeAccountStatusHashCache(latest.id, server.url, observedStatusHashes)
  }
  return {
    observedStatusHashes,
    unchangedAccount: {
      ...latest,
      lastSyncedAt: new Date(),
      syncStatus: 'synced'
    }
  }
}

/**
 * Keeps the hashes the quick check saw now that BDK caught up to them, so the
 * next quick check can skip get_history. A sync that saw none (a check of
 * every address) drops the cache: its hashes predate the history it just
 * stored, and a history that reverts to one of them (an evicted or replaced
 * payment) would go unnoticed.
 */
function persistSyncedStatusHashes(
  accountId: string,
  serverUrl: string,
  hashes: StatusHashMap
) {
  if (Object.keys(hashes).length === 0) {
    clearAccountStatusHashCache(accountId)
    return
  }
  mergeAccountStatusHashCache(accountId, serverUrl, hashes)
}

type PartialSyncParams = {
  account: Account
  isScanFull: boolean
  quickCheckDetectedChange: boolean
  scanWallet: BdkWallet
  server: Server
  stopGap: number
}

/**
 * When the quick check found the change and the SDK can sync chosen scripts,
 * sync only the addresses that can change if none is reused (plus their
 * UTXOs and unconfirmed txids) instead of every revealed address.
 */
function pickPartialSyncTarget({
  account,
  isScanFull,
  quickCheckDetectedChange,
  scanWallet,
  server,
  stopGap
}: PartialSyncParams) {
  if (isScanFull || !quickCheckDetectedChange || server.backend === 'rpc') {
    return undefined
  }
  if (!supportsPartialScriptSync(scanWallet, server.backend)) {
    return undefined
  }
  const target = getPartialSyncTarget(account, stopGap)
  const isEmpty =
    target.scripts.length === 0 &&
    target.outpoints.length === 0 &&
    target.txids.length === 0
  return isEmpty ? undefined : target
}

function scanScopeOf(isScanFull: boolean, isPartial: boolean) {
  if (isScanFull) {
    return 'deep'
  }
  return isPartial ? 'quick' : 'full'
}

function shouldQuickCheck(
  latest: Account,
  server: Server,
  skipQuickCheck: boolean
) {
  if (skipQuickCheck || server.backend === 'rpc') {
    return false
  }
  return canQuickCheck({ account: latest })
}

async function syncWalletAccount({
  config,
  controls,
  forceFullScan,
  lastKnownBlockHeight,
  latest,
  server,
  setLastKnownBlockHeight,
  setSyncProgress: storeSyncProgress,
  setSyncStatus,
  skipQuickCheck,
  wallet
}: WalletSyncParams): Promise<Account | null> {
  const { finishScan, reportProgress, signal } = controls
  storeSyncProgress(latest.id, { tasksDone: 0, totalTasks: 0 })
  setSyncStatus(latest.id, 'syncing')

  const lastProgress = { tasksDone: -1 }
  function setSyncProgress(id: string, progress: SyncProgress) {
    // A replaced sync must not overwrite the new one's progress.
    if (signal.aborted) {
      return
    }
    // Only real advancement keeps a sync alive: Core can report the same
    // rescan height for as long as it is stuck.
    if (progress.tasksDone !== lastProgress.tasksDone) {
      lastProgress.tasksDone = progress.tasksDone
      reportProgress()
    }
    storeSyncProgress(id, progress)
  }

  const checkpoint = wallet.latestCheckpoint()
  const switchingFromRpc = server.backend !== 'rpc' && !!latest.rpcLastBlockHash
  const isFullScan = shouldFullScan({
    account: latest,
    checkpoint,
    forceFullScan
  })

  // RPC backend always uses the Bitcoin Core wallet path (importdescriptors +
  // rescanblockchain + listtransactions) — the same approach as Sparrow Wallet.
  // Compact block filters are not used for RPC.
  const useCoreWallet = usesCoreWallet(server)
  const scanWallet = useCoreWallet
    ? wallet
    : await walletForServerChain(latest, wallet, server, signal)
  // A wallet replaced for another chain starts empty: find all its history.
  const isOnOtherChain = scanWallet !== wallet
  // A wallet whose database an account lock deleted is empty too, but the
  // account's addresses still hold, so syncing all of them brings it back.
  const hasLostHistory =
    !useCoreWallet &&
    hasWalletLostAccountHistory(
      latest,
      (txid) => scanWallet.getTx(txid) !== undefined
    )

  let quickCheckDetectedChange = false
  let pendingStatusHashes: StatusHashMap = {}
  if (
    !isOnOtherChain &&
    !hasLostHistory &&
    shouldQuickCheck(latest, server, forceFullScan || skipQuickCheck)
  ) {
    const { observedStatusHashes, unchangedAccount } = await quickCheckAccount({
      config,
      controls,
      latest,
      server,
      setSyncProgress
    })
    if (signal.aborted) {
      return null
    }
    if (unchangedAccount) {
      finishScan()
      return unchangedAccount
    }
    pendingStatusHashes = observedStatusHashes
    quickCheckDetectedChange = true
  }

  const isGeneratedWallet = latest.keys[0]?.creationType === 'generateMnemonic'

  // If the store tip isn't ready yet, ask the node directly so the
  // birthday estimate and scan range are always correct.
  let tip: number | undefined =
    lastKnownBlockHeight > 0 ? lastKnownBlockHeight : undefined
  if (!tip && server.backend === 'rpc' && server.url) {
    try {
      const rpc = new BitcoinRpc(
        server.url,
        server.rpcCredentials?.username ?? '',
        server.rpcCredentials?.password ?? ''
      )
      tip = await rpc.getBlockCount()
      setLastKnownBlockHeight(tip)
    } catch {
      // non-critical — sync will fall back to checkpointHeight
    }
  }

  // Birthday for scan purposes:
  // - Generated wallets: createdAt IS the real birthday (wallet was just made)
  // - Imported wallets:  only the user-set birthdayDate counts;
  //                      createdAt is just the app import date — useless as scan floor
  const effectiveBirthday = isGeneratedWallet
    ? latest.createdAt
    : (latest.birthdayDate ?? undefined)

  let walletSummary: ReturnType<typeof getWalletOverview>
  let newRpcLastBlockHash: string | undefined

  let ranFullCheck = true
  if (useCoreWallet && server.rpcCredentials) {
    // Start indeterminate; block-count progress only exists during a full
    // rescan. Incremental syncs (listsinceblock) have no scan phase, so
    // this stays indeterminate rather than showing a misleading 100%.
    setSyncProgress(latest.id, { tasksDone: 0, totalTasks: 0, unit: 'blocks' })
    const coreResult = await syncWithCoreWallet(
      latest,
      wallet,
      server.url,
      server.rpcCredentials,
      appNetworkToBdkNetwork(server.network),
      config.stopGap,
      (currentHeight, tipHeight, meta) => {
        setSyncProgress(latest.id, {
          currentBlockTimeSec: meta?.currentBlockTimeSec,
          scanFromTimeSec: meta?.scanFromTimeSec,
          tasksDone: currentHeight,
          totalTasks: tipHeight,
          transactionsFound: meta?.transactionsFound,
          unit: 'blocks'
        })
      },
      () => signal.aborted,
      server.rpcWalletName,
      server.rpcScanFromHeight
    )
    walletSummary = coreResult
    newRpcLastBlockHash = coreResult.rpcLastBlockHash
  } else {
    // An RPC catch-up starts at the wallet's checkpoint, the genesis block for
    // an empty wallet, while a full scan starts at the birthday.
    const isScanFull =
      isFullScan ||
      isOnOtherChain ||
      (hasLostHistory && server.backend === 'rpc')
    // An RPC block scan only matches revealed scripts, so a recovery scan
    // needs the stored addresses revealed first.
    if (!isScanFull || hasLostHistory) {
      revealKnownAddresses(scanWallet, latest, config.stopGap)
    }
    const partialTarget = pickPartialSyncTarget({
      account: latest,
      isScanFull,
      quickCheckDetectedChange,
      scanWallet,
      server,
      stopGap: config.stopGap
    })
    ranFullCheck = partialTarget === undefined
    const scanScope = scanScopeOf(isScanFull, partialTarget !== undefined)
    const scanUnit = server.backend === 'rpc' ? 'blocks' : 'addresses'
    setSyncProgress(latest.id, {
      scope: scanScope,
      tasksDone: 0,
      totalTasks: 0,
      unit: scanUnit
    })
    await syncWallet(
      scanWallet,
      server.backend,
      server.url,
      config.stopGap,
      isScanFull,
      server.rpcCredentials,
      effectiveBirthday,
      tip,
      server.rpcScanFromHeight,
      isGeneratedWallet,
      {
        onProgress: (tasksDone, totalTasks) =>
          setSyncProgress(latest.id, {
            scope: scanScope,
            tasksDone,
            totalTasks,
            unit: scanUnit
          }),
        partialTarget,
        signal
      }
    )

    const latestCheckpoint = scanWallet.latestCheckpoint()
    if (latestCheckpoint) {
      setLastKnownBlockHeight(latestCheckpoint.height)
    }

    walletSummary = getWalletOverview(
      scanWallet,
      appNetworkToBdkNetwork(server.network),
      config.stopGap
    )
  }

  // Cancelled or timed out during the (potentially long) sync call: the
  // queue has already moved on, so discard the result.
  if (signal.aborted) {
    return null
  }
  finishScan()

  // Capture cached prices before overwriting transactions with fresh BDK data
  const cachedPrices: Record<string, Prices> = {}
  for (const tx of latest.transactions) {
    if (tx.prices && Object.keys(tx.prices).length > 0) {
      cachedPrices[tx.id] = tx.prices
    }
  }

  let updatedAccount: Account = {
    ...latest,
    addresses: walletSummary.addresses,
    summary: walletSummary.summary,
    transactions: withFirstSeenTimes(
      latest.transactions,
      walletSummary.transactions,
      new Date()
    ),
    utxos: walletSummary.utxos
  }

  if (newRpcLastBlockHash) {
    updatedAccount.rpcLastBlockHash = newRpcLastBlockHash
  }

  updatedAccount.addresses = parseAccountAddressesDetails(updatedAccount)
  updatedAccount = updateAccountObjectLabels(updatedAccount)

  const { fiatCurrency } = usePriceStore.getState()

  // Apply cached prices and collect timestamps only for unpriced transactions
  const unpricedTimestamps: number[] = []
  for (const tx of updatedAccount.transactions) {
    const cached = cachedPrices[tx.id]
    if (cached !== undefined) {
      tx.prices = { ...cached }
    }
    if (tx.prices?.[fiatCurrency] !== undefined || !tx.timestamp) {
      continue
    }
    unpricedTimestamps.push(formatTimestamp(tx.timestamp))
  }

  if (unpricedTimestamps.length > 0) {
    const uniqueTimestamps = [...new Set(unpricedTimestamps)]
    try {
      // Bounded so a slow price API can't hold the sync slot or the result.
      const priceMap = await withTimeout(
        resolveHistoricalPrices(fiatCurrency, uniqueTimestamps),
        SYNC_PRICE_LOOKUP_TIMEOUT_MS
      )
      for (const tx of updatedAccount.transactions) {
        if (tx.prices?.[fiatCurrency] !== undefined || !tx.timestamp) {
          continue
        }
        const price = priceMap[formatTimestamp(tx.timestamp)]
        if (price !== undefined) {
          tx.prices = { ...tx.prices, [fiatCurrency]: price }
        }
      }
    } catch {
      toast.error(t('account.sync.historicalPricesFailed'))
    }
  }

  // Reuse prior object references for transactions that did not change,
  // so the transaction list only re-renders rows that actually differ.
  updatedAccount.transactions = reconcileTransactions(
    latest.transactions,
    updatedAccount.transactions
  )

  updatedAccount.syncStatus = 'synced'
  updatedAccount.lastSyncedAt = new Date()
  if (ranFullCheck) {
    updatedAccount.lastFullCheckAt = updatedAccount.lastSyncedAt
  }

  // Cancelled while prices loaded: the queue drops this result, so its hashes
  // must not get ahead of the account the app keeps.
  if (signal.aborted) {
    return null
  }

  persistSyncedStatusHashes(latest.id, server.url, pendingStatusHashes)

  // After a successful Electrum/Esplora sync, clear rpcLastBlockHash
  // so returning to RPC can still use listsinceblock from a fresh tip.
  if (switchingFromRpc) {
    updatedAccount.rpcLastBlockHash = undefined
  }

  return updatedAccount
}

function handleSyncError(
  account: Account,
  error: unknown,
  reportError: SyncErrorReporter
): Account | null {
  const msg = error instanceof Error ? error.message : String(error)
  if (msg === SYNC_CANCELLED_ERROR) {
    settleCancelledSyncStatus(account.id)
    return null
  }

  if (error instanceof ElectrumUnreachableError) {
    void markServerConnectionFailed(error.url)
  }
  const syncStatus = error instanceof SyncTimeoutError ? 'timeout' : 'error'
  writeSyncStatus(account.id, syncStatus)
  const latest =
    useAccountsStore.getState().accounts.find((a) => a.id === account.id) ??
    account
  reportError(latest.name ?? latest.id, error)
  return { ...latest, syncStatus }
}

type SyncDepth = Pick<WalletSyncParams, 'forceFullScan' | 'skipQuickCheck'>

// How deep the account's current job goes: a deep rescan (2) also checks
// every address (1), which a default sync (0) may skip.
const depthOfCurrentJob = new Map<string, number>()

function depthRank({ forceFullScan, skipQuickCheck }: SyncDepth) {
  if (forceFullScan) {
    return 2
  }
  return skipQuickCheck ? 1 : 0
}

/**
 * A deeper request replaces the account's current job; anything else joins
 * it. So a "Check all addresses" never cancels a queued deep rescan.
 */
function replacesCurrentJob(accountId: string, depth: SyncDepth) {
  if (!hasCurrentSyncRun(accountId)) {
    return false
  }
  const requested = depthRank(depth)
  return requested > 0 && requested > (depthOfCurrentJob.get(accountId) ?? 0)
}

async function runQueuedWalletSync(
  account: Account,
  wallet: BdkWallet,
  depth: SyncDepth,
  controls: SyncTaskControls
): Promise<Account | null> {
  // A cancelled or stalled sync of this account may still be inside the
  // native call; never run two. Bounded, so one stuck on a dead server can't
  // hold this account forever.
  const earlierSyncSettled = await waitForAccountSyncWork(
    account.id,
    SUPERSEDED_SYNC_WAIT_TIMEOUT_MS
  )
  if (!earlierSyncSettled) {
    throw new Error(t('account.sync.earlierSyncStuck'))
  }
  if (controls.signal.aborted) {
    return null
  }

  const target = resolveSyncTarget(account.id, controls.isPriority)
  if (!target) {
    return null
  }
  return runOnCoreNodeExclusively(account.id, target.server, controls, () => {
    // Waiting behind another account's Core sync can take hours: the server
    // or the connection mode may have changed since.
    const current = resolveSyncTarget(account.id, controls.isPriority)
    if (!current || !isSameServerEndpoint(current.server, target.server)) {
      return Promise.resolve(null)
    }
    return trackAccountSyncWork(
      account.id,
      syncWalletAccount({ ...current, ...depth, controls, wallet })
    )
  })
}

type SyncTarget = Omit<
  WalletSyncParams,
  'controls' | 'forceFullScan' | 'skipQuickCheck' | 'wallet'
>

/**
 * What a job syncs with, read when it is about to run rather than when it was
 * queued: the server or stop gap may have changed while it waited (or a
 * backup restore just replaced them). Null when the job must not run.
 */
function resolveSyncTarget(
  accountId: string,
  isPriority: boolean
): SyncTarget | null {
  const {
    configs,
    lastKnownBlockHeight,
    selectedNetwork,
    setLastKnownBlockHeight
  } = useBlockchainStore.getState()
  const { server, config } = configs[selectedNetwork]
  const { accounts, setSyncProgress, setSyncStatus } =
    useAccountsStore.getState()
  const latest = accounts.find((a) => a.id === accountId)
  // Deleted while it waited, or the user switched networks: this server must
  // not receive the account's descriptors.
  if (!latest || latest.network !== selectedNetwork) {
    return null
  }
  // The user turned automatic syncing off while this background job waited.
  if (!isPriority && config.connectionMode === 'manual') {
    return null
  }
  return {
    config,
    lastKnownBlockHeight,
    latest,
    server,
    setLastKnownBlockHeight,
    setSyncProgress,
    setSyncStatus
  }
}

function usesCoreWallet(server: Server) {
  return server.backend === 'rpc' && !!server.rpcCredentials
}

/**
 * Bitcoin Core wallet syncs to the same node run one at a time: accounts can
 * share a Core wallet, and the rescan one starts would abort another's.
 * Waiting behind another account's rescan is not a stall, so it keeps the job
 * alive, and the account shows as queued meanwhile.
 */
function runOnCoreNodeExclusively(
  accountId: string,
  server: Server,
  controls: SyncTaskControls,
  work: () => Promise<Account | null>
): Promise<Account | null> {
  if (!usesCoreWallet(server)) {
    return work()
  }
  if (isCoreNodeBusy(server.url)) {
    writeSyncStatus(accountId, 'queued')
  }
  const heartbeat = setInterval(
    controls.reportProgress,
    CORE_NODE_WAIT_HEARTBEAT_MS
  )
  controls.signal.addEventListener('abort', () => clearInterval(heartbeat))
  return runExclusiveOnCoreNode(server.url, () => {
    clearInterval(heartbeat)
    return controls.signal.aborted ? Promise.resolve(null) : work()
  })
}

type QueueWalletSyncParams = SyncDepth & {
  account: Account
  isPriority: boolean
  reportError: SyncErrorReporter
  /** A request joining a running sync also gets its result. */
  shareResult: boolean
  wallet: BdkWallet
}

/**
 * Queue a sync for this account. A second request for an account that is
 * already queued or syncing shares that job instead of starting another,
 * and resolves to null so callers don't write the same result twice.
 * `forceFullScan` replaces a running incremental sync. `skipQuickCheck`
 * checks every address even when a quick check would do. Never rejects.
 */
async function queueWalletSync({
  account,
  forceFullScan,
  isPriority,
  reportError,
  shareResult,
  skipQuickCheck,
  wallet
}: QueueWalletSyncParams): Promise<Account | null> {
  const depth = { forceFullScan, skipQuickCheck }
  if (replacesCurrentJob(account.id, depth)) {
    cancelAccountSync(account.id)
  }
  const isDuplicate = hasCurrentSyncRun(account.id)
  if (!isDuplicate) {
    depthOfCurrentJob.set(account.id, depthRank(depth))
  }

  const outcome = await walletSyncQueue
    .enqueue(
      account.id,
      (controls) => runQueuedWalletSync(account, wallet, depth, controls),
      {
        onQueued: () => writeSyncStatus(account.id, 'queued'),
        priority: isPriority,
        timeoutMs: () => {
          const { configs, selectedNetwork } = useBlockchainStore.getState()
          return getSyncStallTimeoutMs(configs[selectedNetwork].server)
        }
      }
    )
    .then(
      (value) => ({ value }),
      (error: unknown) => ({ error })
    )
  if (!hasCurrentSyncRun(account.id)) {
    depthOfCurrentJob.delete(account.id)
  }

  if ('error' in outcome) {
    // The request that started the sync reports the failure.
    return isDuplicate
      ? null
      : handleSyncError(account, outcome.error, reportError)
  }
  if (outcome.value === null) {
    settleCancelledSyncStatus(account.id)
  }
  return isDuplicate && !shareResult ? null : outcome.value
}

type SyncAccountOptions = {
  isPriority?: boolean
  reportError?: SyncErrorReporter
}

function useSyncAccountWithWallet() {
  function syncAccountWithWallet(
    account: Account,
    wallet: BdkWallet,
    forceFullScan = false,
    isPriority = false,
    reportError: SyncErrorReporter = reportSyncFailure
  ): Promise<Account | null> {
    return queueWalletSync({
      account,
      forceFullScan,
      isPriority,
      reportError,
      shareResult: false,
      skipQuickCheck: false,
      wallet
    })
  }

  /**
   * Like syncAccountWithWallet as a priority sync, but a sync already running
   * for the account resolves with its result instead of null.
   */
  function syncAccountNow(
    account: Account,
    wallet: BdkWallet
  ): Promise<Account | null> {
    return queueWalletSync({
      account,
      forceFullScan: false,
      isPriority: true,
      reportError: reportSyncFailure,
      shareResult: true,
      skipQuickCheck: false,
      wallet
    })
  }

  /** Checks every address, never a quick check. */
  function checkAllAccountAddresses(
    account: Account,
    wallet: BdkWallet,
    {
      isPriority = true,
      reportError = reportSyncFailure
    }: SyncAccountOptions = {}
  ): Promise<Account | null> {
    return queueWalletSync({
      account,
      forceFullScan: false,
      isPriority,
      reportError,
      shareResult: false,
      skipQuickCheck: true,
      wallet
    })
  }

  return { checkAllAccountAddresses, syncAccountNow, syncAccountWithWallet }
}

export default useSyncAccountWithWallet
