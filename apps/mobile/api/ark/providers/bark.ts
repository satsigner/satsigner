import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils'
import {
  AutoRefreshStrategy,
  Config,
  ExitState_Tags,
  ExitTxStatus_Tags,
  extractTxFromPsbt,
  LightningSendStatus_Tags,
  LogLevel,
  Network as BarkNetwork,
  OnchainUtxo_Tags,
  OnchainWallet,
  RecoveryStatus_Tags,
  RoundFlowKind,
  setLogger,
  VtxoLockHolder,
  VtxoLockHolder_Tags,
  VtxoState_Tags,
  Wallet,
  WalletNotification_Tags,
  WalletNotifications
} from '@secondts/bark-react-native'
import type {
  BarkLogger,
  BoardCosignSession,
  BoardFundingInfo,
  EmergencyExitFeeEstimate,
  ExitState,
  ExitTx,
  FeeEstimate,
  LightningReceive,
  LightningSendStatus,
  Movement,
  OnchainUtxo,
  OnchainWalletLike,
  PendingBoard,
  RecoveryReport,
  Vtxo,
  WalletLike,
  WalletNotification
} from '@secondts/bark-react-native'

import { registerArkProvider } from '@/api/ark/registry'
import { recordNetworkOperation } from '@/api/networkLog/recorder'
import {
  ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
  ARK_BOARD_EXPIRY_HEIGHT,
  ARK_BOARD_PAYJOIN_NATIVE_MISSING,
  ARK_DAEMON_STOP_TIMEOUT_MS,
  ARK_EXIT_LOCK_ID,
  ARK_RECOVERY_LOCK_ID,
  ARK_LEGACY_BOARD_FUNDING_MISMATCH,
  ARK_LIGHTNING_INVOICE_EXPIRY_SECS,
  ARK_LIGHTNING_INVOICE_TOKEN,
  ARK_LIGHTNING_RECEIVE_SETTLED_STATE,
  ARK_LIGHTNING_RETRY_FOR_SECS,
  ARK_LIGHTNING_SEND_WAIT,
  ARK_NO_HTLC_VTXOS_LOCKED,
  ARK_ONCHAIN_MIN_FEE_RATE_SAT_PER_VB,
  ARK_PENDING_RACE_TIMEOUT_MS,
  ARK_PENDING_TXID,
  ARK_ROUND_TX_REQUIRED_CONFIRMATIONS,
  ARK_SAT_PER_KWU_PER_SAT_PER_VB,
  ARK_WALLET_RELEASED_WHILE_OPENING
} from '@/constants/ark'
import type {
  ArkBalance,
  ArkBoardCosignSession,
  ArkBoardFunding,
  ArkBoardFundingInfo,
  ArkBolt11Invoice,
  ArkDerivedAddress,
  ArkEmergencyExitFee,
  ArkExit,
  ArkExitClaimDraft,
  ArkFeeEstimate,
  ArkLightningReceive,
  ArkLightningSendResult,
  ArkLightningSendState,
  ArkMovement,
  ArkMovementEvent,
  ArkNotificationListener,
  ArkNotificationUnsubscribe,
  ArkOnchainBalance,
  ArkOnchainFeeRates,
  ArkOnchainUtxo,
  ArkPendingBoard,
  ArkRecoveryIssue,
  ArkRecoveryState,
  ArkServer,
  ArkServerInfo,
  ArkVtxo,
  ArkWalletArgs,
  ArkWalletProvider
} from '@/types/models/Ark'
import type { DevConsoleLevel } from '@/types/models/DevConsole'
import type { NetworkEvent } from '@/types/models/NetworkLog'
import type { Network } from '@/types/settings/blockchain'
import { ArkOperationBusyError, ArkSeedInUseError } from '@/utils/arkError'
import { getQueuedRefreshInputVtxoIds } from '@/utils/arkMovement'
import {
  filterCurrentArkVtxos,
  isArkVtxoBusy,
  moveBusyArkVtxosOutOfSpendable
} from '@/utils/arkVtxo'
import type { ArkBusyVtxoIds, ArkRefreshThresholds } from '@/utils/arkVtxo'
import {
  devLog,
  formatConsoleArgs,
  isDevConsoleAvailable
} from '@/utils/devConsole'
import { decodeLightningInvoice } from '@/utils/lightningInvoiceDecoder'
import { normalizeMnemonic } from '@/utils/seed'
import { withTimeout } from '@/utils/time'

const walletCache = new Map<string, WalletLike>()
const serverByWalletAccount = new Map<string, ArkServer>()
const onchainWalletCache = new Map<string, OnchainWalletLike>()
const inflightOpens = new Map<string, Promise<void>>()
const inflightSyncs = new Map<string, Promise<void>>()
const notificationsCache = new Map<string, WalletNotifications>()
const activeUnsubscribes = new Map<string, Set<ArkNotificationUnsubscribe>>()
// Operations still running in the wallet that block a new one with the same
// key, counted so each one releases only its own hold. Starting the same one
// again before it settles could spend the same funds twice.
const heldOperations = new Map<string, number>()
// Bumped by every release, so an open that was still running when its wallet
// was released destroys what it opened instead of caching it again.
const walletGenerations = new Map<string, number>()
const releasesInProgress = new Set<Promise<unknown>>()
const EXIT_LOCK_HOLDER = new VtxoLockHolder.Action({ id: ARK_EXIT_LOCK_ID })
const EXIT_STATES_LEAVING_VTXO: ReadonlySet<ExitState_Tags> = new Set([
  ExitState_Tags.Canceled,
  ExitState_Tags.VtxoSwept
])
// The account each open seed belongs to, per Ark server. Two wallets on one
// seed act on the same VTXOs: their daemons race to refresh the same coins
// and the server refuses one of them, which can let a VTXO expire. Keyed by a
// hash so this map holds no mnemonic.
const seedHolders = new Map<string, string>()

function getWalletGeneration(accountId: string): number {
  return walletGenerations.get(accountId) ?? 0
}

/**
 * Logs a provider call that makes bark contact a server. bark does not say
 * which requests it sends, so one entry stands for the whole call.
 */
function logged<Args extends unknown[], Result>(
  event: NetworkEvent,
  server: 'arkUrl' | 'esploraUrl',
  operation: (accountId: string, ...args: Args) => Promise<Result>
) {
  return (accountId: string, ...args: Args): Promise<Result> =>
    recordNetworkOperation(
      {
        event,
        source: 'native',
        url: serverByWalletAccount.get(accountId)?.[server] ?? ''
      },
      () => operation(accountId, ...args)
    )
}

function getSeedKey({ mnemonic, server }: ArkWalletArgs): string {
  const seedId = `${server.network}|${server.arkUrl}|${normalizeMnemonic(mnemonic)}`
  return bytesToHex(sha256(utf8ToBytes(seedId)))
}

function claimSeed(args: ArkWalletArgs): void {
  const seedKey = getSeedKey(args)
  const holder = seedHolders.get(seedKey)
  if (holder !== undefined && holder !== args.accountId) {
    throw new ArkSeedInUseError()
  }
  seedHolders.set(seedKey, args.accountId)
}

function releaseSeedClaim(accountId: string): void {
  for (const [seedKey, holder] of seedHolders) {
    if (holder === accountId) {
      seedHolders.delete(seedKey)
    }
  }
}

function appNetworkToBarkNetwork(network: Network): BarkNetwork {
  switch (network) {
    case 'bitcoin': {
      return BarkNetwork.Bitcoin
    }
    case 'signet': {
      return BarkNetwork.Signet
    }
    case 'testnet': {
      return BarkNetwork.Testnet
    }
    default: {
      return BarkNetwork.Signet
    }
  }
}

// A self-signed refresh only lands if the app is open for a whole round, which
// a phone rarely is. A delegated one is run by the Ark server.
function buildConfig(server: ArkServer): Config {
  return Config.create({
    autoRefreshStrategy: AutoRefreshStrategy.Delegated,
    esploraAddress: server.esploraUrl,
    roundTxRequiredConfirmations: ARK_ROUND_TX_REQUIRED_CONFIRMATIONS,
    serverAddress: server.arkUrl
  })
}

type BarkBoardPayjoinWallet = Pick<
  WalletLike,
  'boardFundingAddress' | 'boardPsbt' | 'legacyBoardFundingAddress'
>

function getBoardPayjoinWallet(accountId: string): BarkBoardPayjoinWallet {
  const wallet = getCachedWallet(accountId)
  if (
    typeof wallet.boardFundingAddress !== 'function' ||
    typeof wallet.boardPsbt !== 'function' ||
    typeof wallet.legacyBoardFundingAddress !== 'function'
  ) {
    throw new TypeError(ARK_BOARD_PAYJOIN_NATIVE_MISSING)
  }
  return wallet
}

function getCachedWallet(accountId: string): WalletLike {
  const wallet = walletCache.get(accountId)
  if (!wallet) {
    throw new Error(`Ark wallet not opened for account '${accountId}'`)
  }
  return wallet
}

function throwIfReleasedSince(accountId: string, generation: number): void {
  if (getWalletGeneration(accountId) !== generation) {
    throw new Error(ARK_WALLET_RELEASED_WHILE_OPENING)
  }
}

function hasLostVtxos({ abandoned, foreign }: RecoveryReport): boolean {
  return abandoned.vtxoIds.length + foreign.vtxoIds.length > 0
}

function getRecoveryIssue(wallet: WalletLike): ArkRecoveryIssue | null {
  const status = wallet.recoveryStatus()
  if (status.tag === RecoveryStatus_Tags.Failed) {
    return 'failed'
  }
  if (status.tag === RecoveryStatus_Tags.NotRun) {
    return null
  }
  return hasLostVtxos(status.inner.report) ? 'incomplete' : null
}

// bark tells how the recovery from seed ended only on the open that creates
// the wallet, so it is read before anything that can still fail that open.
function reportRecoveryIssue(
  wallet: WalletLike,
  onRecoveryIssue: ArkWalletArgs['onRecoveryIssue']
): void {
  try {
    const issue = getRecoveryIssue(wallet)
    if (issue) {
      onRecoveryIssue?.(issue)
    }
  } catch (error) {
    devLog(
      'ark',
      `reading the recovery status failed: ${formatConsoleArgs([error])}`,
      'warn'
    )
  }
}

// Once a recovery is over its report is gone, but the VTXOs it gave up on stay
// locked by it.
async function fetchRecoveryState(
  accountId: string
): Promise<ArkRecoveryState> {
  const wallet = getCachedWallet(accountId)
  const report = await wallet.pendingRecovery()
  if (report) {
    return {
      isPending: true,
      issue: hasLostVtxos(report) ? 'incomplete' : null
    }
  }
  const vtxos = await wallet.vtxos()
  const gaveUp = vtxos.some((vtxo) =>
    isVtxoLockedBy(vtxo, ARK_RECOVERY_LOCK_ID)
  )
  return { isPending: false, issue: gaveUp ? 'incomplete' : null }
}

// Since bark 0.12, boarding, exits and the daemon use the onchain wallet
// supplied at open time (`WalletOpenArgs.onchain`), so it must be created
// upfront instead of lazily. The generation is read before waiting on a
// running release, so a release that starts during that wait still cancels
// this open.
async function openNativeWallets(args: ArkWalletArgs): Promise<void> {
  const generation = getWalletGeneration(args.accountId)
  await Promise.allSettled(releasesInProgress)
  throwIfReleasedSince(args.accountId, generation)
  const onchainWallet = await OnchainWallet.default_(
    appNetworkToBarkNetwork(args.server.network),
    args.mnemonic,
    buildConfig(args.server),
    args.datadir
  )
  try {
    throwIfReleasedSince(args.accountId, generation)
    const wallet = await Wallet.open(
      appNetworkToBarkNetwork(args.server.network),
      args.mnemonic,
      buildConfig(args.server),
      {
        createIfNotExists: true,
        createWithoutServer: false,
        datadir: args.datadir,
        onchain: onchainWallet,
        runDaemon: true,
        skipRecovery: args.isNewSeed ?? false
      }
    )
    reportRecoveryIssue(wallet, args.onRecoveryIssue)
    if (getWalletGeneration(args.accountId) !== generation) {
      await stopAndDestroyWallet({ onchainWallet: undefined, wallet })
      throw new Error(ARK_WALLET_RELEASED_WHILE_OPENING)
    }
    walletCache.set(args.accountId, wallet)
  } catch (error) {
    if (OnchainWallet.instanceOf(onchainWallet)) {
      onchainWallet.uniffiDestroy()
    }
    throw error
  }
  onchainWalletCache.set(args.accountId, onchainWallet)
}

const openLoggedWallets = logged(
  'arkWalletOpen',
  'arkUrl',
  (_accountId, args: ArkWalletArgs) => openNativeWallets(args)
)

// The seed is claimed before the first await, so of two wallets on one seed
// opening at once, only one gets to open.
async function openWalletWithOnchain(args: ArkWalletArgs): Promise<void> {
  const generation = getWalletGeneration(args.accountId)
  claimSeed(args)
  serverByWalletAccount.set(args.accountId, args.server)
  await openLoggedWallets(args.accountId, args).catch((error: unknown) => {
    // A release in between already dropped the claim, and a later open of
    // this account may hold it again.
    if (getWalletGeneration(args.accountId) === generation) {
      releaseSeedClaim(args.accountId)
    }
    throw error
  })
}

// A release drops these entries while the work still runs, so the work removes
// only its own entry, never the one a later call put in its place.
async function trackInflight(
  inflight: Map<string, Promise<void>>,
  accountId: string,
  promise: Promise<void>
): Promise<void> {
  inflight.set(accountId, promise)
  try {
    await promise
  } finally {
    if (inflight.get(accountId) === promise) {
      inflight.delete(accountId)
    }
  }
}

// The created wallet stays cached and openWallet skips cached wallets, so the
// daemon has to start here or it never runs for this wallet until a restart.
// It is tracked like an open, so a release cancels it too.
async function createWallet(args: ArkWalletArgs): Promise<void> {
  await trackInflight(
    inflightOpens,
    args.accountId,
    openWalletWithOnchain(args)
  )
}

// A self-signed refresh, as bark 0.9.0 made them, waits for the app to be
// open when its round starts, which a phone rarely is. Until then bark leaves
// its VTXOs out of delegated refreshes, so they can expire. Nothing is signed
// before the round starts, so dropping one that still waits is safe.
async function cancelWaitingSelfSignedRounds(wallet: WalletLike) {
  const roundStates = await wallet.pendingRoundStates()
  const cancels = await Promise.allSettled(
    roundStates
      .filter((roundState) => roundState.state === RoundFlowKind.Pending)
      .map((roundState) => wallet.cancelPendingRound(roundState.id))
  )
  for (const cancel of cancels) {
    if (cancel.status === 'rejected') {
      logSelfSignedCancelFailure(cancel.reason)
    }
  }
}

function logSelfSignedCancelFailure(error: unknown) {
  devLog(
    'ark',
    `cancel waiting self-signed refresh failed: ${formatConsoleArgs([error])}`,
    'warn'
  )
}

const syncNativeWallet = logged('arkWalletSync', 'arkUrl', (accountId) =>
  getCachedWallet(accountId).sync()
)

async function openAndCacheWallet(args: ArkWalletArgs): Promise<void> {
  const generation = getWalletGeneration(args.accountId)
  await openWalletWithOnchain(args)
  const wallet = getCachedWallet(args.accountId)
  await cancelWaitingSelfSignedRounds(wallet).catch(logSelfSignedCancelFailure)
  await syncExitLocks(wallet).catch(logExitLockFailure)
  try {
    await syncNativeWallet(args.accountId)
  } catch (error) {
    // Evict so the next open retries the initial sync instead of serving
    // a cached wallet that never completed it. After a release the cache
    // may already hold the wallet a later open made.
    if (getWalletGeneration(args.accountId) === generation) {
      releaseWallet(args.accountId)
    }
    throw error
  }
  throwIfReleasedSince(args.accountId, generation)
}

async function syncWallet(accountId: string): Promise<void> {
  const inflight = inflightSyncs.get(accountId)
  if (inflight) {
    return inflight
  }
  await trackInflight(inflightSyncs, accountId, syncNativeWallet(accountId))
}

// The wallet is cached before its first sync finishes, so a caller arriving
// in between waits for that open instead of using a wallet that may still be
// evicted when the sync fails.
async function openWallet(args: ArkWalletArgs): Promise<void> {
  const inflight = inflightOpens.get(args.accountId)
  if (inflight) {
    return inflight
  }
  if (walletCache.has(args.accountId)) {
    return
  }
  await trackInflight(inflightOpens, args.accountId, openAndCacheWallet(args))
}

function mapWalletNotification(
  accountId: string,
  event: WalletNotification
): ArkMovementEvent | null {
  if (event.tag === WalletNotification_Tags.MovementCreated) {
    return {
      accountId,
      effectiveBalanceSats: Number(event.inner.movement.effectiveBalanceSats),
      movementId: event.inner.movement.id,
      paymentHash: event.inner.movement.paymentHash,
      status: event.inner.movement.status,
      subsystemKind: event.inner.movement.subsystemKind,
      subsystemName: event.inner.movement.subsystemName,
      type: 'created'
    }
  }
  if (event.tag === WalletNotification_Tags.MovementUpdated) {
    return {
      accountId,
      effectiveBalanceSats: Number(event.inner.movement.effectiveBalanceSats),
      movementId: event.inner.movement.id,
      paymentHash: event.inner.movement.paymentHash,
      status: event.inner.movement.status,
      subsystemKind: event.inner.movement.subsystemKind,
      subsystemName: event.inner.movement.subsystemName,
      type: 'updated'
    }
  }
  return null
}

function getOrCreateNotifications(accountId: string): WalletNotifications {
  const existing = notificationsCache.get(accountId)
  if (existing) {
    return existing
  }
  const wallet = getCachedWallet(accountId)
  const notifications = new WalletNotifications(wallet)
  notificationsCache.set(accountId, notifications)
  return notifications
}

function getOrCreateUnsubscribes(
  accountId: string
): Set<ArkNotificationUnsubscribe> {
  const existing = activeUnsubscribes.get(accountId)
  if (existing) {
    return existing
  }
  const set = new Set<ArkNotificationUnsubscribe>()
  activeUnsubscribes.set(accountId, set)
  return set
}

function subscribeNotifications(
  accountId: string,
  listener: ArkNotificationListener
): ArkNotificationUnsubscribe {
  const notifications = getOrCreateNotifications(accountId)
  const innerUnsubscribe = notifications.subscribe((event) => {
    const mapped = mapWalletNotification(accountId, event)
    if (mapped) {
      listener(mapped)
    }
  })
  const unsubscribes = getOrCreateUnsubscribes(accountId)
  const unsubscribe: ArkNotificationUnsubscribe = () => {
    innerUnsubscribe()
    unsubscribes.delete(unsubscribe)
  }
  unsubscribes.add(unsubscribe)
  return unsubscribe
}

type DetachedWallet = {
  onchainWallet: OnchainWalletLike | undefined
  wallet: WalletLike | undefined
}

function detachWallet(accountId: string): DetachedWallet {
  walletGenerations.set(accountId, getWalletGeneration(accountId) + 1)
  releaseSeedClaim(accountId)
  const unsubscribes = activeUnsubscribes.get(accountId)
  if (unsubscribes) {
    for (const unsubscribe of unsubscribes) {
      unsubscribe()
    }
    activeUnsubscribes.delete(accountId)
  }
  notificationsCache.delete(accountId)
  // A sync still running on this wallet must not stand in for one of the next.
  inflightSyncs.delete(accountId)
  const onchainWallet = onchainWalletCache.get(accountId)
  onchainWalletCache.delete(accountId)
  const wallet = walletCache.get(accountId)
  walletCache.delete(accountId)
  return { onchainWallet, wallet }
}

function destroyWallet({ onchainWallet, wallet }: DetachedWallet): void {
  if (onchainWallet && OnchainWallet.instanceOf(onchainWallet)) {
    onchainWallet.uniffiDestroy()
  }
  if (wallet && Wallet.instanceOf(wallet)) {
    wallet.uniffiDestroy()
  }
}

function releaseWallet(accountId: string): void {
  destroyWallet(detachWallet(accountId))
}

// bark only guarantees nothing keeps running in the background (talking to
// the Ark server, writing to the datadir) once stopDaemonWait settles.
// Releasing the handle alone does not wait for the daemon.
async function stopWalletDaemon(wallet: WalletLike): Promise<void> {
  try {
    await withTimeout(wallet.stopDaemonWait(), ARK_DAEMON_STOP_TIMEOUT_MS)
  } catch {
    // The wallet is released either way.
  }
}

async function stopAndDestroyWallet(detached: DetachedWallet): Promise<void> {
  if (detached.wallet) {
    await stopWalletDaemon(detached.wallet)
  }
  destroyWallet(detached)
}

// Every wallet and running open leaves the caches at once, so the next session
// opens a new wallet instead of getting one about to be destroyed or an open
// about to fail. That open waits, up to the stop timeout, for the daemons here
// to stop and for the cancelled opens to give up, so it does not start beside
// a wallet still closing on the same datadir. A release also waits for the
// ones before it, so a wipe right after a lock deletes no datadir in use.
async function releaseAllWallets(): Promise<void> {
  const earlierReleases = [...releasesInProgress]
  const cancelledOpens = [...inflightOpens.values()]
  const accountIds = new Set([
    ...walletCache.keys(),
    ...onchainWalletCache.keys(),
    ...inflightOpens.keys()
  ])
  inflightOpens.clear()
  const detached = [...accountIds].map(detachWallet)
  const release = Promise.allSettled([
    ...earlierReleases,
    ...detached.map(stopAndDestroyWallet),
    ...cancelledOpens.map((open) =>
      withTimeout(open, ARK_DAEMON_STOP_TIMEOUT_MS)
    )
  ])
  releasesInProgress.add(release)
  try {
    await release
  } finally {
    releasesInProgress.delete(release)
  }
}

function isWalletOpen(accountId: string): boolean {
  return walletCache.has(accountId)
}

// A daemon's connection to the Ark server can die unnoticed while the app is
// in the background. A woken daemon reconnects and syncs right away.
async function wakeWallets(): Promise<void> {
  await Promise.allSettled(
    [...walletCache.values()].map((wallet) => wallet.wakeDaemon())
  )
}

function newAddress(accountId: string): Promise<string> {
  const wallet = getCachedWallet(accountId)
  return wallet.newAddress()
}

async function deriveAddresses(
  accountId: string,
  startIndex: number,
  count: number
): Promise<ArkDerivedAddress[]> {
  const wallet = getCachedWallet(accountId)
  const indices = Array.from(
    { length: count },
    (_, offset) => startIndex + offset
  )
  const addresses: ArkDerivedAddress[] = []
  for (const index of indices) {
    // peekAddress only returns already-revealed addresses and errors for
    // indices beyond the last derived one, so stop at the first failure.
    try {
      addresses.push({ address: await wallet.peekAddress(index), index })
    } catch {
      break
    }
  }
  return addresses
}

async function createBolt11Invoice(
  accountId: string,
  amountSats: number,
  description?: string
): Promise<ArkBolt11Invoice> {
  const wallet = getCachedWallet(accountId)
  const invoice = await wallet.bolt11Invoice(
    BigInt(amountSats),
    description,
    ARK_LIGHTNING_INVOICE_TOKEN,
    ARK_LIGHTNING_INVOICE_EXPIRY_SECS
  )
  return {
    amountSats: Number(invoice.amountSats),
    invoice: invoice.invoice,
    paymentHash: invoice.paymentHash
  }
}

function mapMovement(movement: Movement): ArkMovement {
  return {
    completedAt: movement.completedAt ?? null,
    createdAt: movement.createdAt,
    effectiveBalanceSats: Number(movement.effectiveBalanceSats),
    exitedVtxoIds: movement.exitedVtxoIds,
    id: movement.id,
    inputVtxoIds: movement.inputVtxoIds,
    intendedBalanceSats: Number(movement.intendedBalanceSats),
    metadataJson: movement.metadataJson,
    offchainFeeSats: Number(movement.offchainFeeSats),
    outputVtxoIds: movement.outputVtxoIds,
    receivedOnAddresses: movement.receivedOnAddresses,
    sentToAddresses: movement.sentToAddresses,
    status: movement.status,
    subsystemKind: movement.subsystemKind,
    subsystemName: movement.subsystemName,
    updatedAt: movement.updatedAt
  }
}

async function fetchMovements(accountId: string): Promise<ArkMovement[]> {
  const wallet = getCachedWallet(accountId)
  const movements = await wallet.history()
  return movements.map(mapMovement)
}

function mapLightningSendStatus(
  status: LightningSendStatus,
  fallbackInvoice: string,
  fallbackAmountSats: number
): ArkLightningSendResult {
  if (status.tag === LightningSendStatus_Tags.Paid) {
    return {
      amountSats: fallbackAmountSats,
      htlcVtxoCount: ARK_NO_HTLC_VTXOS_LOCKED,
      invoice: fallbackInvoice,
      preimage: status.inner.preimage
    }
  }
  if (status.tag === LightningSendStatus_Tags.InProgress) {
    const { send } = status.inner
    return {
      amountSats: Number(send.amountSats),
      htlcVtxoCount: send.htlcVtxoCount,
      invoice: send.invoice
    }
  }
  return {
    amountSats: fallbackAmountSats,
    htlcVtxoCount: ARK_NO_HTLC_VTXOS_LOCKED,
    invoice: fallbackInvoice
  }
}

function mapLightningSendState(
  status: LightningSendStatus
): ArkLightningSendState {
  if (status.tag === LightningSendStatus_Tags.Paid) {
    return { preimage: status.inner.preimage, status: 'paid' }
  }
  if (status.tag === LightningSendStatus_Tags.InProgress) {
    return { status: 'inProgress' }
  }
  return { status: 'unknown' }
}

async function checkLightningSend(
  accountId: string,
  paymentHash: string
): Promise<ArkLightningSendState> {
  const status = await getCachedWallet(accountId).checkLightningPayment(
    paymentHash,
    ARK_LIGHTNING_SEND_WAIT
  )
  return mapLightningSendState(status)
}

async function sendArkoor(
  accountId: string,
  arkAddress: string,
  amountSats: number
): Promise<void> {
  const wallet = getCachedWallet(accountId)
  await wallet.sendArkoorPayment(arkAddress, BigInt(amountSats))
}

function invoiceAmountSats(invoice: string): number {
  try {
    return Number(decodeLightningInvoice(invoice).num_satoshis) || 0
  } catch {
    return 0
  }
}

async function payBolt11(
  accountId: string,
  invoice: string,
  amountSats?: number
): Promise<ArkLightningSendResult> {
  const wallet = getCachedWallet(accountId)
  const amount = amountSats === undefined ? undefined : BigInt(amountSats)
  const status = await wallet.payLightningInvoice(
    invoice,
    amount,
    ARK_LIGHTNING_SEND_WAIT,
    ARK_LIGHTNING_RETRY_FOR_SECS
  )
  return mapLightningSendStatus(
    status,
    invoice,
    amountSats ?? invoiceAmountSats(invoice)
  )
}

async function payLightningAddress(
  accountId: string,
  address: string,
  amountSats: number,
  comment?: string
): Promise<ArkLightningSendResult> {
  const wallet = getCachedWallet(accountId)
  const status = await wallet.payLightningAddress(
    address,
    BigInt(amountSats),
    comment,
    ARK_LIGHTNING_SEND_WAIT,
    ARK_LIGHTNING_RETRY_FOR_SECS
  )
  return mapLightningSendStatus(status, '', amountSats)
}

function mapFeeEstimate(estimate: FeeEstimate): ArkFeeEstimate {
  return {
    feeSats: Number(estimate.feeSats),
    grossAmountSats: Number(estimate.grossAmountSats),
    netAmountSats: Number(estimate.netAmountSats),
    vtxoIdsSpent: estimate.vtxosSpent
  }
}

async function estimateArkoorFee(
  accountId: string,
  amountSats: number
): Promise<ArkFeeEstimate> {
  const wallet = getCachedWallet(accountId)
  const estimate = await wallet.estimateArkoorPaymentFee(BigInt(amountSats))
  return mapFeeEstimate(estimate)
}

async function estimateLightningSendFee(
  accountId: string,
  amountSats: number
): Promise<ArkFeeEstimate> {
  const wallet = getCachedWallet(accountId)
  const estimate = await wallet.estimateLightningSendFee(BigInt(amountSats))
  return mapFeeEstimate(estimate)
}

function mapVtxo(vtxo: Vtxo, spendable: boolean): ArkVtxo {
  return {
    amountSats: Number(vtxo.amountSats),
    exitDepth: vtxo.exitDepth,
    expiryHeight: vtxo.expiryHeight,
    id: vtxo.id,
    kind: vtxo.kind,
    spendable,
    state: vtxo.state.tag
  }
}

// bark keeps a VTXO spendable until its exit commits on-chain or its queued
// refresh round starts, so it could be picked again and spent twice. Inputs
// of a started round are already locked and outside spendableVtxos.
async function fetchBusyVtxoIds(wallet: WalletLike): Promise<ArkBusyVtxoIds> {
  const [exitVtxos, movements] = await Promise.all([
    wallet.getExitVtxos(),
    wallet.history()
  ])
  const liveExits = exitVtxos.filter(
    (exit) => exit.state.tag !== ExitState_Tags.Canceled
  )
  return {
    exiting: new Set(liveExits.map((exit) => exit.vtxoId)),
    inRound: new Set(getQueuedRefreshInputVtxoIds(movements))
  }
}

async function listSpendableVtxos(accountId: string): Promise<ArkVtxo[]> {
  const wallet = getCachedWallet(accountId)
  const [vtxos, busy] = await Promise.all([
    wallet.spendableVtxos(),
    fetchBusyVtxoIds(wallet)
  ])
  return vtxos
    .filter((vtxo) => !isArkVtxoBusy(vtxo.id, busy))
    .map((vtxo) => mapVtxo(vtxo, true))
}

async function listAllVtxos(accountId: string): Promise<ArkVtxo[]> {
  const wallet = getCachedWallet(accountId)
  const [all, spendable, busy] = await Promise.all([
    wallet.allVtxos(),
    wallet.spendableVtxos(),
    fetchBusyVtxoIds(wallet)
  ])
  const spendableIds = new Set(spendable.map((vtxo) => vtxo.id))
  return filterCurrentArkVtxos(
    all.map((vtxo) =>
      mapVtxo(vtxo, spendableIds.has(vtxo.id) && !isArkVtxoBusy(vtxo.id, busy))
    )
  )
}

function isVtxoLockedBy({ state }: Vtxo, lockId: string): boolean {
  if (state.tag !== VtxoState_Tags.Locked) {
    return false
  }
  const { holder } = state.inner
  return (
    holder?.tag === VtxoLockHolder_Tags.Action && holder.inner.id === lockId
  )
}

// Starting an exit leaves its VTXOs spendable in bark, so a payment or an
// automatic refresh could still spend them. A VTXO something else already
// holds stays with that holder.
async function syncExitLocks(wallet: WalletLike): Promise<void> {
  const [exits, vtxos] = await Promise.all([
    wallet.listAllExits(false, false),
    wallet.vtxos()
  ])
  const exitingIds = new Set(
    exits
      .filter((exit) => !EXIT_STATES_LEAVING_VTXO.has(exit.state.tag))
      .map((exit) => exit.vtxoId)
  )
  const unlocked = vtxos.filter(
    (vtxo) =>
      vtxo.state.tag === VtxoState_Tags.Spendable && exitingIds.has(vtxo.id)
  )
  const leftLocked = vtxos.filter(
    (vtxo) => isVtxoLockedBy(vtxo, ARK_EXIT_LOCK_ID) && !exitingIds.has(vtxo.id)
  )
  const changes = await Promise.allSettled([
    ...unlocked.map((vtxo) => wallet.lockVtxos([vtxo.id], EXIT_LOCK_HOLDER)),
    ...leftLocked.map((vtxo) => wallet.unlockVtxos([vtxo.id], EXIT_LOCK_HOLDER))
  ])
  for (const change of changes) {
    if (change.status === 'rejected') {
      logExitLockFailure(change.reason)
    }
  }
}

function logExitLockFailure(error: unknown) {
  devLog(
    'ark',
    `updating the locks of exiting VTXOs failed: ${formatConsoleArgs([error])}`,
    'warn'
  )
}

function startWalletExit(
  wallet: WalletLike,
  vtxoIds?: string[]
): Promise<void> {
  if (vtxoIds === undefined) {
    return wallet.startExitForEntireWallet()
  }
  if (vtxoIds.length === 0) {
    throw new Error('No VTXOs selected for exit')
  }
  return wallet.startExitForVtxos(vtxoIds)
}

async function startExit(accountId: string, vtxoIds?: string[]): Promise<void> {
  const wallet = getCachedWallet(accountId)
  // bark can fail on one VTXO after it started the exits of others.
  try {
    await startWalletExit(wallet, vtxoIds)
  } finally {
    await syncExitLocks(wallet).catch(logExitLockFailure)
  }
}

type ArkExitStateFields = Pick<
  ArkExit,
  | 'awaitingCpfpBroadcast'
  | 'claimTxid'
  | 'claimableAtHeight'
  | 'confirmedTxCount'
  | 'status'
  | 'tipHeight'
  | 'totalTxCount'
>

function countConfirmedExitTxs(transactions: ExitTx[]): number {
  return transactions.filter(
    (transaction) => transaction.status.tag === ExitTxStatus_Tags.Confirmed
  ).length
}

function isAwaitingCpfpBroadcast(transactions: ExitTx[]): boolean {
  return transactions.some(
    (transaction) =>
      transaction.status.tag === ExitTxStatus_Tags.AwaitingCpfpBroadcast
  )
}

function mapExitState(state: ExitState): ArkExitStateFields {
  const { tipHeight } = state.inner
  switch (state.tag) {
    case ExitState_Tags.Start: {
      return { status: 'starting', tipHeight }
    }
    case ExitState_Tags.Processing: {
      return {
        awaitingCpfpBroadcast: isAwaitingCpfpBroadcast(
          state.inner.transactions
        ),
        confirmedTxCount: countConfirmedExitTxs(state.inner.transactions),
        status: 'processing',
        tipHeight,
        totalTxCount: state.inner.transactions.length
      }
    }
    case ExitState_Tags.AwaitingDelta: {
      return {
        claimableAtHeight: state.inner.claimableHeight,
        status: 'awaitingDelta',
        tipHeight
      }
    }
    case ExitState_Tags.Claimable: {
      return {
        claimableAtHeight: state.inner.claimableSince.height,
        status: 'claimable',
        tipHeight
      }
    }
    case ExitState_Tags.ClaimInProgress: {
      return {
        claimTxid: state.inner.claimTxid,
        status: 'claimInProgress',
        tipHeight
      }
    }
    case ExitState_Tags.Claimed: {
      return { claimTxid: state.inner.txid, status: 'claimed', tipHeight }
    }
    case ExitState_Tags.VtxoAlreadySpent: {
      return { status: 'alreadySpent', tipHeight }
    }
    case ExitState_Tags.VtxoSwept: {
      return { status: 'swept', tipHeight }
    }
    case ExitState_Tags.Canceled: {
      return { status: 'canceled', tipHeight }
    }
    default: {
      const unreachable: never = state
      return unreachable
    }
  }
}

// Exit statuses carry no amount, and finished exits leave getExitVtxos, so the
// amount comes from the VTXO record when the wallet still has it.
async function listExits(accountId: string): Promise<ArkExit[]> {
  const wallet = getCachedWallet(accountId)
  const statuses = await wallet.listAllExits(false, false)
  return Promise.all(
    statuses.map(async (status) => {
      const vtxo = await wallet
        .getVtxoById(status.vtxoId)
        .catch(() => undefined)
      return {
        ...mapExitState(status.state),
        amountSats: vtxo ? Number(vtxo.amountSats) : undefined,
        vtxoId: status.vtxoId
      }
    })
  )
}

function syncExits(accountId: string): Promise<void> {
  return getCachedWallet(accountId).syncExits()
}

function mapEmergencyExitFee(
  estimate: EmergencyExitFeeEstimate
): ArkEmergencyExitFee {
  return {
    claimFeeSats: Number(estimate.claimFeeSats),
    exitBroadcastFeeSats: Number(estimate.exitBroadcastFeeSats),
    feeRateSatPerVb: Number(estimate.feeRateSatPerVb),
    totalFeeSats: Number(estimate.totalFeeSats)
  }
}

async function estimateEmergencyExitFee(
  accountId: string,
  vtxoIds: string[]
): Promise<ArkEmergencyExitFee> {
  const estimate = await getCachedWallet(accountId).estimateEmergencyExitFee(
    vtxoIds,
    undefined,
    undefined,
    undefined
  )
  return mapEmergencyExitFee(estimate)
}

async function buildExitClaim(
  accountId: string,
  vtxoIds: string[],
  bitcoinAddress: string,
  feeRateSatPerVb: number
): Promise<ArkExitClaimDraft> {
  if (vtxoIds.length === 0) {
    throw new Error('No exits selected for claim')
  }
  const claim = await getCachedWallet(accountId).drainExits(
    vtxoIds,
    false,
    bitcoinAddress,
    BigInt(feeRateSatPerVb)
  )
  return {
    feeSats: Number(claim.feeSats),
    psbtBase64: claim.psbtBase64,
    skippedVtxoIds: claim.skippedVtxoIds,
    vtxoIds: claim.vtxoIds
  }
}

async function signExitClaim(
  accountId: string,
  psbtBase64: string
): Promise<string> {
  const signedPsbt =
    await getCachedWallet(accountId).signExitClaimInputs(psbtBase64)
  return extractTxFromPsbt(signedPsbt)
}

function holdOperation(operationKey: string) {
  heldOperations.set(operationKey, (heldOperations.get(operationKey) ?? 0) + 1)
}

function releaseOperation(operationKey: string) {
  const remaining = (heldOperations.get(operationKey) ?? 0) - 1
  if (remaining > 0) {
    heldOperations.set(operationKey, remaining)
    return
  }
  heldOperations.delete(operationKey)
}

/**
 * A timed-out operation holds its key until it settles. An exclusive one
 * holds it from the start, because a concurrent one with the same matcher
 * could take its movement notification.
 */
function raceMovementCreated(
  label: string,
  accountId: string,
  matchesMovement: (movement: Movement) => boolean,
  startOperation: () => Promise<string>,
  { exclusive = false }: { exclusive?: boolean } = {}
): Promise<string> {
  const operationKey = `${accountId}:${label}`
  if (heldOperations.has(operationKey)) {
    return Promise.reject(new ArkOperationBusyError())
  }
  const hold = { held: false }
  function holdOnce() {
    if (!hold.held) {
      hold.held = true
      holdOperation(operationKey)
    }
  }
  if (exclusive) {
    holdOnce()
  }
  const notifications = getOrCreateNotifications(accountId)
  const operation = startOperation()
  return new Promise<string>((resolve, reject) => {
    let settled = false

    function settle(complete: () => void) {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      unsubscribe()
      complete()
    }

    const timer = setTimeout(() => {
      settle(() => {
        holdOnce()
        reject(new Error(`${label}: no movement created within timeout`))
      })
    }, ARK_PENDING_RACE_TIMEOUT_MS)

    const unsubscribe = notifications.subscribe((event) => {
      if (event.tag !== WalletNotification_Tags.MovementCreated) {
        return
      }
      if (!matchesMovement(event.inner.movement)) {
        return
      }
      settle(() => resolve(ARK_PENDING_TXID))
    })

    // A failure after the movement notification already resolved this promise
    // is intentionally not re-thrown: it surfaces as a movement status update.
    async function watchOperation() {
      try {
        const txid = await operation
        settle(() => resolve(txid))
      } catch (error) {
        settle(() => reject(error))
      } finally {
        if (hold.held) {
          releaseOperation(operationKey)
        }
      }
    }

    void watchOperation()
  })
}

async function offboardWalletVtxos(
  wallet: WalletLike,
  vtxoIds: string[],
  bitcoinAddress: string
): Promise<string> {
  const result = await wallet.offboardVtxos(vtxoIds, bitcoinAddress)
  return result.txid
}

function offboardVtxos(
  accountId: string,
  vtxoIds: string[],
  bitcoinAddress: string
): Promise<string> {
  const wallet = getCachedWallet(accountId)
  return raceMovementCreated(
    'ark-offboard',
    accountId,
    (movement) => movement.subsystemKind === 'offboard',
    () => offboardWalletVtxos(wallet, vtxoIds, bitcoinAddress)
  )
}

async function estimateOffboardFee(
  accountId: string,
  bitcoinAddress: string,
  vtxoIds: string[]
): Promise<ArkFeeEstimate> {
  const wallet = getCachedWallet(accountId)
  const estimate = await wallet.estimateOffboardFee(bitcoinAddress, vtxoIds)
  return mapFeeEstimate(estimate)
}

// Returns once the Ark server holds the refresh. The server runs it in its
// next round, so the app does not have to be open when that round starts.
async function refreshVtxos(accountId: string, vtxoIds: string[]) {
  await getCachedWallet(accountId).refreshVtxosDelegated(vtxoIds)
}

async function estimateRefreshFee(
  accountId: string,
  vtxoIds: string[]
): Promise<ArkFeeEstimate> {
  const wallet = getCachedWallet(accountId)
  const estimate = await wallet.estimateRefreshFee(vtxoIds)
  return mapFeeEstimate(estimate)
}

async function offboardToAddress(
  wallet: WalletLike,
  bitcoinAddress: string,
  amountSats: number
): Promise<string> {
  const { txid } = await wallet.sendOnchain(bitcoinAddress, BigInt(amountSats))
  return txid
}

function sendOnchain(
  accountId: string,
  bitcoinAddress: string,
  amountSats: number
): Promise<string> {
  const wallet = getCachedWallet(accountId)
  return raceMovementCreated(
    'ark-sendOnchain',
    accountId,
    (movement) => movement.subsystemKind === 'send_onchain',
    () => offboardToAddress(wallet, bitcoinAddress, amountSats),
    { exclusive: true }
  )
}

async function estimateSendOnchainFee(
  accountId: string,
  bitcoinAddress: string,
  amountSats: number
): Promise<ArkFeeEstimate> {
  const wallet = getCachedWallet(accountId)
  const estimate = await wallet.estimateSendOnchainFee(
    bitcoinAddress,
    BigInt(amountSats)
  )
  return mapFeeEstimate(estimate)
}

function getCachedOnchainWallet(accountId: string): OnchainWalletLike {
  const onchainWallet = onchainWalletCache.get(accountId)
  if (!onchainWallet) {
    throw new Error(`Ark wallet not opened for account '${accountId}'`)
  }
  return onchainWallet
}

async function fetchOnchainBalance(
  accountId: string
): Promise<ArkOnchainBalance> {
  const onchainWallet = getCachedOnchainWallet(accountId)
  await onchainWallet.sync()
  const balance = await onchainWallet.balance()
  return {
    confirmedSats: Number(balance.confirmedSats),
    pendingSats: Number(balance.pendingSats),
    totalSats: Number(balance.totalSats)
  }
}

function newOnchainAddress(accountId: string): Promise<string> {
  const onchainWallet = getCachedOnchainWallet(accountId)
  return onchainWallet.newAddress()
}

function mapPendingBoard(pendingBoard: PendingBoard): ArkPendingBoard {
  return {
    amountSats: Number(pendingBoard.amountSats),
    txid: pendingBoard.txid,
    vtxoId: pendingBoard.vtxoId
  }
}

async function board(
  accountId: string,
  amountSats?: number
): Promise<ArkPendingBoard> {
  const wallet = getCachedWallet(accountId)
  const pendingBoard =
    amountSats === undefined
      ? await wallet.boardAll(ARK_BOARD_EXPIRY_HEIGHT)
      : await wallet.boardAmount(BigInt(amountSats), ARK_BOARD_EXPIRY_HEIGHT)
  return mapPendingBoard(pendingBoard)
}

function mapBoardCosignSession(
  session: BoardCosignSession | undefined,
  openedAt: number
): ArkBoardCosignSession | undefined {
  if (!session) {
    return undefined
  }
  return {
    ephemeralServerPubkey: session.ephemeralServerPubkey,
    expiresAt: openedAt + ARK_BOARD_COSIGN_SESSION_WINDOW_MS,
    serverPubNonce: session.serverPubNonce
  }
}

function toBarkBoardCosignSession(
  session: ArkBoardCosignSession | undefined
): BoardCosignSession | undefined {
  if (!session) {
    return undefined
  }
  return {
    ephemeralServerPubkey: session.ephemeralServerPubkey,
    serverPubNonce: session.serverPubNonce
  }
}

async function boardFundingAddress(
  accountId: string
): Promise<ArkBoardFundingInfo> {
  const wallet = getBoardPayjoinWallet(accountId)
  const openedAt = Date.now()
  const info = await wallet.boardFundingAddress(ARK_BOARD_EXPIRY_HEIGHT)
  return {
    address: info.address,
    expiryHeight: info.expiryHeight,
    session: mapBoardCosignSession(info.session, openedAt),
    userPubkey: info.userPubkey
  }
}

async function resolveBoardFundingInfo(
  wallet: BarkBoardPayjoinWallet,
  funding: ArkBoardFunding
): Promise<BoardFundingInfo> {
  if ('userPubkey' in funding) {
    return {
      address: funding.address,
      expiryHeight: funding.expiryHeight,
      session: toBarkBoardCosignSession(funding.session),
      userPubkey: funding.userPubkey
    }
  }
  const rebuilt = await wallet.legacyBoardFundingAddress(
    funding.keypairIndex,
    funding.expiryHeight
  )
  if (rebuilt.address !== funding.address) {
    throw new Error(ARK_LEGACY_BOARD_FUNDING_MISMATCH)
  }
  return rebuilt
}

async function boardPsbt(
  accountId: string,
  psbtBase64: string,
  funding: ArkBoardFunding
): Promise<ArkPendingBoard> {
  const wallet = getBoardPayjoinWallet(accountId)
  const fundingInfo = await resolveBoardFundingInfo(wallet, funding)
  const pendingBoard = await wallet.boardPsbt(psbtBase64, fundingInfo)
  return mapPendingBoard(pendingBoard)
}

async function estimateLightningReceiveFee(
  accountId: string,
  amountSats: number
): Promise<ArkFeeEstimate> {
  const wallet = getCachedWallet(accountId)
  const estimate = await wallet.estimateLightningReceiveFee(BigInt(amountSats))
  return mapFeeEstimate(estimate)
}

async function estimateBoardFee(
  accountId: string,
  amountSats: number
): Promise<ArkFeeEstimate> {
  const wallet = getCachedWallet(accountId)
  const estimate = await wallet.estimateBoardFee(BigInt(amountSats))
  return mapFeeEstimate(estimate)
}

async function listPendingBoards(
  accountId: string
): Promise<ArkPendingBoard[]> {
  const wallet = getCachedWallet(accountId)
  await wallet.syncPendingBoards()
  const pendingBoards = await wallet.pendingBoards()
  return pendingBoards.map(mapPendingBoard)
}

async function fetchServerInfo(
  accountId: string
): Promise<ArkServerInfo | null> {
  const wallet = getCachedWallet(accountId)
  const info = await wallet.arkInfo()
  if (!info) {
    return null
  }
  return {
    maxVtxoExitDepth: info.maxVtxoExitDepth,
    minBoardAmountSats: Number(info.minBoardAmountSats),
    requiredBoardConfirmations: info.requiredBoardConfirmations,
    vtxoExitDelta: info.vtxoExitDelta,
    vtxoLifetime: info.vtxoLifetime
  }
}

async function fetchBalance(accountId: string): Promise<ArkBalance> {
  const wallet = getCachedWallet(accountId)
  const [balance, spendable, unspent, busy] = await Promise.all([
    wallet.balance(),
    wallet.spendableVtxos(),
    wallet.vtxos(),
    fetchBusyVtxoIds(wallet)
  ])
  // bark counts a locked VTXO only for the holders it knows, so the ones
  // locked here would be missing from every part of the balance.
  const lockedForExitSats = unspent
    .filter((vtxo) => isVtxoLockedBy(vtxo, ARK_EXIT_LOCK_ID))
    .reduce((total, vtxo) => total + Number(vtxo.amountSats), 0)
  const barkBalance = {
    claimableLightningReceiveSats: Number(
      balance.claimableLightningReceiveSats
    ),
    needsRefreshSats: Number(balance.needsRefreshSats),
    pendingArkoorSendSats: Number(balance.pendingArkoorSendSats),
    pendingBoardSats: Number(balance.pendingBoardSats),
    pendingExitSats: Number(balance.pendingExitSats) + lockedForExitSats,
    pendingInRoundSats: Number(balance.pendingInRoundSats),
    pendingLightningSendSats: Number(balance.pendingLightningSendSats),
    pendingOffboardSats: Number(balance.pendingOffboardSats),
    spendableSats: Number(balance.spendableSats)
  }
  const spendableVtxos = spendable.map((vtxo) => mapVtxo(vtxo, true))
  if (!spendableVtxos.some((vtxo) => isArkVtxoBusy(vtxo.id, busy))) {
    return barkBalance
  }
  const thresholds = await fetchRefreshThresholds(accountId, wallet)
  return moveBusyArkVtxosOutOfSpendable(
    barkBalance,
    spendableVtxos,
    busy,
    thresholds
  )
}

// Mirrors how bark splits needs-refresh from spendable. Like bark, judge only
// what is known when the tip or the server info is unavailable.
async function fetchRefreshThresholds(
  accountId: string,
  wallet: WalletLike
): Promise<ArkRefreshThresholds> {
  const [tipHeight, info] = await Promise.all([
    fetchTipHeight(accountId).catch(() => undefined),
    wallet.arkInfo().catch(() => undefined)
  ])
  return { maxExitDepth: info?.maxVtxoExitDepth, tipHeight }
}

function fetchTipHeight(accountId: string): Promise<number> {
  return getCachedOnchainWallet(accountId).tipHeight()
}

function fetchVtxoEncoded(accountId: string, vtxoId: string): Promise<string> {
  return getCachedWallet(accountId).vtxoEncoded(vtxoId)
}

async function fetchVtxoState(
  accountId: string,
  vtxoId: string
): Promise<string> {
  const vtxo = await getCachedWallet(accountId).getVtxoById(vtxoId)
  return vtxo.state.tag
}

function mapLightningReceive(receive: LightningReceive): ArkLightningReceive {
  return {
    amountSats:
      receive.amountSats === undefined ? undefined : Number(receive.amountSats),
    invoice: receive.invoice,
    paymentHash: receive.paymentHash,
    settled: receive.state === ARK_LIGHTNING_RECEIVE_SETTLED_STATE,
    state: receive.state
  }
}

async function fetchLightningReceive(
  accountId: string,
  paymentHash: string
): Promise<ArkLightningReceive> {
  const receive =
    await getCachedWallet(accountId).lightningReceiveState(paymentHash)
  return mapLightningReceive(receive)
}

async function claimLightningReceive(
  accountId: string,
  paymentHash: string
): Promise<ArkLightningReceive> {
  const receive = await getCachedWallet(accountId).tryClaimLightningReceive(
    paymentHash,
    false
  )
  return mapLightningReceive(receive)
}

function mapOnchainUtxo(utxo: OnchainUtxo): ArkOnchainUtxo | null {
  if (utxo.tag !== OnchainUtxo_Tags.Local) {
    return null
  }
  const { outpoint, amountSats, confirmationHeight } = utxo.inner
  return {
    amountSats: Number(amountSats),
    confirmed: confirmationHeight !== undefined,
    outpoint: `${outpoint.txid}:${outpoint.vout}`
  }
}

async function listOnchainUtxos(accountId: string): Promise<ArkOnchainUtxo[]> {
  const onchainWallet = getCachedOnchainWallet(accountId)
  await onchainWallet.sync()
  const utxos = await onchainWallet.utxos()
  return utxos
    .map(mapOnchainUtxo)
    .filter((utxo): utxo is ArkOnchainUtxo => utxo !== null)
}

function satPerKwuToSatPerVb(satPerKwu: bigint): number {
  return Math.max(
    ARK_ONCHAIN_MIN_FEE_RATE_SAT_PER_VB,
    Math.ceil(Number(satPerKwu) / ARK_SAT_PER_KWU_PER_SAT_PER_VB)
  )
}

async function fetchOnchainFeeRate(accountId: string): Promise<number> {
  const { regularSatPerKwu } =
    await getCachedOnchainWallet(accountId).feeRates()
  return satPerKwuToSatPerVb(regularSatPerKwu)
}

async function fetchOnchainFeeRates(
  accountId: string
): Promise<ArkOnchainFeeRates> {
  const rates = await getCachedOnchainWallet(accountId).feeRates()
  return {
    fastSatPerVb: satPerKwuToSatPerVb(rates.fastSatPerKwu),
    regularSatPerVb: satPerKwuToSatPerVb(rates.regularSatPerKwu),
    slowSatPerVb: satPerKwuToSatPerVb(rates.slowSatPerKwu)
  }
}

function sendFromOnchain(
  accountId: string,
  bitcoinAddress: string,
  amountSats: number,
  feeRateSatPerVb: number
): Promise<string> {
  return getCachedOnchainWallet(accountId).send(
    bitcoinAddress,
    BigInt(amountSats),
    BigInt(feeRateSatPerVb)
  )
}

const barkProvider: ArkWalletProvider = {
  board: logged('arkBoard', 'arkUrl', board),
  boardFundingAddress: logged('arkBoard', 'arkUrl', boardFundingAddress),
  boardPsbt: logged('arkBoard', 'arkUrl', boardPsbt),
  buildExitClaim,
  checkLightningSend: logged(
    'arkPaymentStatusFetch',
    'arkUrl',
    checkLightningSend
  ),
  claimLightningReceive: logged(
    'arkPaymentStatusFetch',
    'arkUrl',
    claimLightningReceive
  ),
  createBolt11Invoice: logged(
    'arkInvoiceCreate',
    'arkUrl',
    createBolt11Invoice
  ),
  createWallet,
  deriveAddresses,
  estimateArkoorFee,
  estimateBoardFee,
  estimateEmergencyExitFee,
  estimateLightningReceiveFee,
  estimateLightningSendFee,
  estimateOffboardFee,
  estimateRefreshFee,
  estimateSendOnchainFee,
  fetchBalance,
  fetchLightningReceive,
  fetchMovements,
  fetchOnchainBalance: logged(
    'arkOnchainSync',
    'esploraUrl',
    fetchOnchainBalance
  ),
  fetchOnchainFeeRate: logged('arkFeeFetch', 'esploraUrl', fetchOnchainFeeRate),
  fetchOnchainFeeRates: logged(
    'arkFeeFetch',
    'esploraUrl',
    fetchOnchainFeeRates
  ),
  fetchRecoveryState,
  fetchServerInfo: logged('arkServerInfoFetch', 'arkUrl', fetchServerInfo),
  fetchTipHeight: logged('arkTipHeightFetch', 'esploraUrl', fetchTipHeight),
  fetchVtxoEncoded,
  fetchVtxoState,
  isWalletOpen,
  listAllVtxos,
  listExits,
  listOnchainUtxos: logged('arkOnchainSync', 'esploraUrl', listOnchainUtxos),
  listPendingBoards: logged('arkBoard', 'arkUrl', listPendingBoards),
  listSpendableVtxos,
  newAddress,
  newOnchainAddress,
  offboardVtxos: logged('arkOffboard', 'arkUrl', offboardVtxos),
  openWallet,
  payBolt11: logged('arkPaymentSend', 'arkUrl', payBolt11),
  payLightningAddress: logged('arkPaymentSend', 'arkUrl', payLightningAddress),
  refreshVtxos: logged('arkVtxoRefresh', 'arkUrl', refreshVtxos),
  releaseAllWallets,
  releaseWallet,
  sendArkoor: logged('arkPaymentSend', 'arkUrl', sendArkoor),
  sendFromOnchain: logged('arkOnchainSend', 'esploraUrl', sendFromOnchain),
  sendOnchain: logged('arkOffboard', 'arkUrl', sendOnchain),
  serverId: 'second',
  signExitClaim,
  startExit: logged('arkExit', 'esploraUrl', startExit),
  subscribeNotifications,
  syncExits: logged('arkExit', 'esploraUrl', syncExits),
  syncWallet,
  wakeWallets
}

const BARK_DEV_CONSOLE_LEVELS: Record<LogLevel, DevConsoleLevel> = {
  [LogLevel.Error]: 'error',
  [LogLevel.Warn]: 'warn',
  [LogLevel.Info]: 'info',
  [LogLevel.Debug]: 'info',
  [LogLevel.Trace]: 'info'
}
// bark waits on the JS thread for every line it logs, so only the lines that
// say why a round, refresh or sync failed are worth it.
const BARK_DEV_CONSOLE_MAX_LOG_LEVEL = LogLevel.Warn

const barkDevConsoleLogger: BarkLogger = {
  log: (level, target, message) => {
    devLog('bark', `${target}: ${message}`, BARK_DEV_CONSOLE_LEVELS[level])
  }
}

// Dev and branch builds only, like the dev console itself.
function forwardBarkLogsToDevConsole(): void {
  if (!isDevConsoleAvailable()) {
    return
  }
  try {
    setLogger(barkDevConsoleLogger, BARK_DEV_CONSOLE_MAX_LOG_LEVEL)
  } catch {
    // Another Rust logger in this process came first; the logs are a dev aid.
  }
}

registerArkProvider(barkProvider)
forwardBarkLogsToDevConsole()
