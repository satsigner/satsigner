import { queryOptions, useQueries } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'

import type { fetchLndNodeDashboard } from '@/api/lightning'
import { arkLabelKeys } from '@/db/keys'
import { getArkLabelsByAccount } from '@/db/queries/arkLabels'
import { useAccountsStore } from '@/store/accounts'
import { useAccountVaultSessionStore } from '@/store/accountVaultSession'
import { useArkStore } from '@/store/ark'
import { useBlockchainStore } from '@/store/blockchain'
import { useEcashStore } from '@/store/ecash'
import { useLightningStore } from '@/store/lightning'
import { useNip46Store } from '@/store/nip46'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import type { Label } from '@/types/bips/329'
import type { ArkMovement } from '@/types/models/Ark'
import type { LNDChannel, LNDGetInfoChain } from '@/types/models/Lightning'
import type { Network } from '@/types/settings/blockchain'
import type {
  ProtocolLabelStats,
  SignerDashboardData,
  SignerLayerKey
} from '@/types/ui/dashboard'
import { getAccountTotalBalance } from '@/utils/account'
import { getArkBalanceBreakdown } from '@/utils/ark'
import {
  getArkMovementLabelRef,
  selectArkTransactions
} from '@/utils/arkMovement'

const ALL_SIGNER_LAYERS: SignerLayerKey[] = [
  'bitcoin',
  'ark',
  'ecash',
  'lightning',
  'nostr'
]

type CachedLndDashboard = Awaited<ReturnType<typeof fetchLndNodeDashboard>>

// Cache-only observers: without a queryFn they never fetch, and a refetch
// still runs the owning screen's queryFn (query-core falls back to an observer
// that has one).
function cachedArkMovementsQuery(accountId: string) {
  return queryOptions<ArkMovement[]>({
    enabled: false,
    queryKey: ['ark', 'movements', accountId]
  })
}

function cachedLndDashboardQuery(includeOpenInvoices: boolean) {
  return queryOptions<CachedLndDashboard>({
    enabled: false,
    queryKey: ['lnd', 'node-dashboard', includeOpenInvoices]
  })
}

function arkLabelsQuery(accountId: string) {
  return queryOptions({
    queryFn: () => getArkLabelsByAccount(accountId),
    queryKey: arkLabelKeys.all(accountId),
    staleTime: Infinity
  })
}

export function countArkTransactionLabels(
  movements: ArkMovement[],
  labels: Record<string, Label>
): { labeled: number; total: number } {
  const txMovements = selectArkTransactions(movements)
  const labeled = txMovements.filter((movement) => {
    const entry = labels[getArkMovementLabelRef(movement)]
    return entry?.type === 'tx' && entry.label.trim().length > 0
  }).length
  return { labeled, total: txMovements.length }
}

export function computeLightningDashboardBalance(
  channels: LNDChannel[] | undefined,
  cachedBalance: CachedLndDashboard['balance'] | undefined
): {
  balanceSats: number
  channelSats: number
  localSats: number
  onchainSats: number
  remoteSats: number
} {
  const list = channels ?? []
  const localSats = list.reduce(
    (sum, channel) => sum + Number(channel.local_balance ?? 0),
    0
  )
  const remoteSats = list.reduce(
    (sum, channel) => sum + Number(channel.remote_balance ?? 0),
    0
  )
  const onchainSats = Number(cachedBalance?.onchain_balance ?? 0)
  const channelSats =
    channels !== undefined
      ? localSats
      : Number(cachedBalance?.channel_balance ?? 0)
  return {
    balanceSats: onchainSats + channelSats,
    channelSats,
    localSats,
    onchainSats,
    remoteSats
  }
}

export function doesLndMatchNetwork(
  chains: LNDGetInfoChain[] | undefined,
  selectedNetwork: Network
): boolean {
  if (!chains || chains.length === 0) {
    return selectedNetwork === 'bitcoin'
  }
  const expectedLndNetwork =
    selectedNetwork === 'bitcoin' ? 'mainnet' : selectedNetwork
  return chains.some(
    (entry) => entry.network.toLowerCase() === expectedLndNetwork
  )
}

export function useSignerDashboardData(): SignerDashboardData {
  const selectedNetwork = useBlockchainStore((state) => state.selectedNetwork)
  const [rawBtcPrice, fiatCurrency] = usePriceStore(
    useShallow((state) => [state.btcPrice, state.fiatCurrency])
  )
  const [privacyMode, fetchCurrentPrices, currencyUnit, brantaLookupMode] =
    useSettingsStore(
      useShallow((state) => [
        state.privacyMode,
        state.fetchCurrentPrices,
        state.currencyUnit,
        state.brantaLookupMode
      ])
    )
  const btcPrice = fetchCurrentPrices ? rawBtcPrice : 0

  const accounts = useAccountsStore((state) => state.accounts)
  const unlockedVaults = useAccountVaultSessionStore(
    (state) => state.unlockedVaults
  )
  const [arkAccounts, arkBalances, arkOnchainBalances, arkStats] = useArkStore(
    useShallow((state) => [
      state.accounts,
      state.balances,
      state.onchainBalances,
      state.stats
    ])
  )
  const [ecashAccounts, ecashMints, ecashProofs, ecashTransactions] =
    useEcashStore(
      useShallow((state) => [
        state.accounts,
        state.mints,
        state.proofs,
        state.transactions
      ])
    )
  const [lightningConfig, lightningStatus] = useLightningStore(
    useShallow((state) => [state.config, state.status])
  )
  const [nostrIdentities, activeIdentityNpub] = useNostrIdentityStore(
    useShallow((state) => [state.identities, state.activeIdentityNpub])
  )
  const [nip46PendingRequests, nip46Sessions] = useNip46Store(
    useShallow((state) => [state.pendingRequests, state.sessions])
  )

  const networkArkAccounts = arkAccounts.filter(
    (account) => account.network === selectedNetwork
  )
  const arkMovementQueries = useQueries({
    queries: networkArkAccounts.map((account) =>
      cachedArkMovementsQuery(account.id)
    )
  })
  const arkLabelQueries = useQueries({
    queries: networkArkAccounts.map((account) => arkLabelsQuery(account.id))
  })
  const [closedLndQuery, openLndQuery] = useQueries({
    queries: [cachedLndDashboardQuery(false), cachedLndDashboardQuery(true)]
  })

  const networkBtcAccounts = accounts.filter(
    (account) => account.network === selectedNetwork
  )
  const lockedBtcAccounts = networkBtcAccounts.filter(
    (account) => account.passwordProtected && !unlockedVaults[account.id]
  )
  const accessibleBtcAccounts = networkBtcAccounts.filter(
    (account) => !(account.passwordProtected && !unlockedVaults[account.id])
  )
  const btcBalanceSats = accessibleBtcAccounts.reduce(
    (sum, account) => sum + getAccountTotalBalance(account.summary),
    0
  )
  const btcWatchOnlyAccounts = accessibleBtcAccounts.filter(
    (account) => account.policyType === 'watchonly'
  )
  const watchOnlyBalanceSats = btcWatchOnlyAccounts.reduce(
    (sum, account) => sum + getAccountTotalBalance(account.summary),
    0
  )
  const btcMempoolPendingSats = accessibleBtcAccounts.reduce(
    (sum, account) => sum + account.summary.satsInMempool,
    0
  )
  const btcUtxoCount = accessibleBtcAccounts.reduce(
    (sum, account) => sum + account.summary.numberOfUtxos,
    0
  )
  const btcSyncingCount = accessibleBtcAccounts.filter(
    (account) => account.isSyncing === true || account.syncStatus === 'syncing'
  ).length
  const topBtcAccount = { balance: -1, name: undefined as string | undefined }
  for (const account of accessibleBtcAccounts) {
    const bal = getAccountTotalBalance(account.summary)
    if (bal > topBtcAccount.balance) {
      topBtcAccount.balance = bal
      topBtcAccount.name = account.name
    }
  }

  const arkTotals = {
    needsRefreshSats: 0,
    onchainSats: 0,
    pendingSats: 0,
    spendableSats: 0,
    totalSats: 0,
    vtxoCount: 0
  }
  const arkLabelTotals = { known: true, labeled: 0, total: 0 }
  for (const [index, account] of networkArkAccounts.entries()) {
    const balance = arkBalances[account.id]
    const onchainBalance = arkOnchainBalances[account.id]
    const stats = arkStats[account.id]
    const breakdown = getArkBalanceBreakdown(balance, onchainBalance)
    const spendable = balance?.spendableSats ?? 0
    const onchainConfirmed =
      breakdown.rows.find((row) => row.key === 'onchain')?.amountSats ?? 0
    const needsRefresh = balance?.needsRefreshSats ?? 0
    const pending =
      (onchainBalance?.pendingSats ?? 0) +
      (balance?.pendingBoardSats ?? 0) +
      (balance?.pendingInRoundSats ?? 0) +
      (balance?.pendingArkoorSendSats ?? 0) +
      (balance?.pendingLightningSendSats ?? 0) +
      (balance?.claimableLightningReceiveSats ?? 0) +
      (balance?.pendingOffboardSats ?? 0) +
      (balance?.pendingExitSats ?? 0)

    arkTotals.totalSats += breakdown.totalSats
    arkTotals.spendableSats += spendable
    arkTotals.onchainSats += onchainConfirmed
    arkTotals.needsRefreshSats += needsRefresh
    arkTotals.pendingSats += pending
    arkTotals.vtxoCount += stats?.numberOfVtxos ?? 0

    const movements = arkMovementQueries[index]?.data
    const labels = arkLabelQueries[index]?.data
    if (!movements || !labels) {
      arkLabelTotals.known = false
      continue
    }
    const { labeled, total } = countArkTransactionLabels(movements, labels)
    arkLabelTotals.labeled += labeled
    arkLabelTotals.total += total
  }

  const ecashTotals = {
    balanceSats: 0,
    connectedMints: 0,
    mintCount: 0,
    mintStatuses: [] as boolean[]
  }
  const ecashLabelTotals = { labeled: 0, total: 0 }
  for (const account of ecashAccounts) {
    const proofs = ecashProofs[account.id] ?? []
    const mints = ecashMints[account.id] ?? []
    const txs = ecashTransactions[account.id] ?? []
    for (const proof of proofs) {
      ecashTotals.balanceSats += proof.amount
    }
    for (const mint of mints) {
      const isConnected = Boolean(mint.isConnected)
      ecashTotals.mintStatuses.push(isConnected)
      if (isConnected) {
        ecashTotals.connectedMints += 1
      }
    }
    ecashTotals.mintCount += mints.length
    ecashLabelTotals.total += txs.length
    for (const tx of txs) {
      if ((tx.label ?? tx.memo ?? '').trim().length > 0) {
        ecashLabelTotals.labeled += 1
      }
    }
  }
  const ecashIncludedInTotal = selectedNetwork === 'bitcoin'

  const lightningActive = lightningConfig !== null
  const lightningChannels = lightningStatus.channels ?? []
  const closedUpdatedAt = closedLndQuery.data
    ? closedLndQuery.dataUpdatedAt
    : -1
  const openUpdatedAt = openLndQuery.data ? openLndQuery.dataUpdatedAt : -1
  const cachedLnd =
    openUpdatedAt > closedUpdatedAt
      ? openLndQuery.data
      : (closedLndQuery.data ?? openLndQuery.data)
  const {
    balanceSats: lightningBalanceSats,
    localSats: channelLocalSats,
    onchainSats: lightningOnchainSats,
    remoteSats: channelRemoteSats
  } = computeLightningDashboardBalance(
    lightningStatus.channels,
    cachedLnd?.balance
  )
  const lightningIncludedInTotal = doesLndMatchNetwork(
    lightningStatus.nodeInfo?.chains,
    selectedNetwork
  )

  const activeNostrIdentity =
    nostrIdentities.find((item) => item.npub === activeIdentityNpub) ??
    nostrIdentities[0]
  const nostrActive = nostrIdentities.length > 0

  const activeLayerFlags: Record<SignerLayerKey, boolean> = {
    ark: networkArkAccounts.length > 0,
    bitcoin: networkBtcAccounts.length > 0,
    ecash: ecashAccounts.length > 0,
    lightning: lightningActive,
    nostr: nostrActive
  }
  const uncreatedLayers = ALL_SIGNER_LAYERS.filter(
    (layer) => !activeLayerFlags[layer]
  )

  const txLabels: ProtocolLabelStats[] = []
  if (activeLayerFlags.bitcoin) {
    const btcLabelTotals = { labeled: 0, total: 0 }
    for (const account of networkBtcAccounts) {
      for (const tx of account.transactions) {
        btcLabelTotals.total += 1
        const txLabel =
          tx.label?.trim() || account.labels[tx.id]?.label?.trim() || ''
        if (txLabel.length > 0) {
          btcLabelTotals.labeled += 1
        }
      }
    }
    txLabels.push({
      labeled: btcLabelTotals.labeled,
      protocol: 'bitcoin',
      total: btcLabelTotals.total,
      unlabeled: btcLabelTotals.total - btcLabelTotals.labeled
    })
  }
  if (activeLayerFlags.ark && arkLabelTotals.known) {
    txLabels.push({
      labeled: arkLabelTotals.labeled,
      protocol: 'ark',
      total: arkLabelTotals.total,
      unlabeled: arkLabelTotals.total - arkLabelTotals.labeled
    })
  }
  if (activeLayerFlags.ecash) {
    txLabels.push({
      labeled: ecashLabelTotals.labeled,
      protocol: 'ecash',
      total: ecashLabelTotals.total,
      unlabeled: ecashLabelTotals.total - ecashLabelTotals.labeled
    })
  }
  if (activeLayerFlags.lightning && cachedLnd) {
    const { rawInvoices, transactions: lndTxs } = cachedLnd
    const lndLabeled = lndTxs.filter((tx) => {
      if (tx.type === 'lightning_receive') {
        const raw = rawInvoices[tx.id]
        if (raw) {
          return (raw.description || raw.memo || '').trim().length > 0
        }
      }
      return (tx.description ?? '').trim().length > 0
    }).length
    txLabels.push({
      labeled: lndLabeled,
      protocol: 'lightning',
      total: lndTxs.length,
      unlabeled: lndTxs.length - lndLabeled
    })
  }

  const totalBalanceSats =
    btcBalanceSats +
    arkTotals.totalSats +
    (ecashIncludedInTotal ? ecashTotals.balanceSats : 0) +
    (lightningIncludedInTotal ? lightningBalanceSats : 0)

  const brantaActive = brantaLookupMode !== 'off'
  const brantaVerifiedCount = networkBtcAccounts.reduce(
    (sum, account) =>
      sum + account.transactions.filter((tx) => Boolean(tx.branta)).length,
    0
  )

  return {
    agentSessions: {
      active: false,
      summary: {
        activeSessions: 0,
        latestPeerName: '',
        latestStatusLabel: '',
        pendingSignatures: 0,
        workingCount: 0
      }
    },
    ark: {
      accountCount: networkArkAccounts.length,
      active: activeLayerFlags.ark,
      needsRefreshSats: arkTotals.needsRefreshSats,
      onchainSats: arkTotals.onchainSats,
      pendingSats: arkTotals.pendingSats,
      singleAccountId:
        networkArkAccounts.length === 1 ? networkArkAccounts[0].id : undefined,
      spendableSats: arkTotals.spendableSats,
      totalSats: arkTotals.totalSats,
      vtxoCount: arkTotals.vtxoCount
    },
    bitcoin: {
      accountCount: networkBtcAccounts.length,
      active: activeLayerFlags.bitcoin,
      balanceSats: btcBalanceSats,
      mempoolPendingSats: btcMempoolPendingSats,
      singleAccountId:
        networkBtcAccounts.length === 1 ? networkBtcAccounts[0].id : undefined,
      syncingCount: btcSyncingCount,
      topAccountName: topBtcAccount.name,
      utxoCount: btcUtxoCount,
      watchOnlyCount: btcWatchOnlyAccounts.length
    },
    branta: {
      active: brantaActive,
      mode: brantaLookupMode,
      verifiedCount: brantaVerifiedCount
    },
    btcPrice,
    calendar: {
      active: false,
      reminders: [],
      upcomingCount: 0
    },
    currencyUnit,
    ecash: {
      accountCount: ecashAccounts.length,
      active: activeLayerFlags.ecash,
      balanceSats: ecashTotals.balanceSats,
      connectedMints: ecashTotals.connectedMints,
      includedInTotal: ecashIncludedInTotal,
      mintCount: ecashTotals.mintCount,
      mintStatuses: ecashTotals.mintStatuses,
      singleAccountId:
        ecashAccounts.length === 1 ? ecashAccounts[0].id : undefined
    },
    excludedPasswordProtectedCount: lockedBtcAccounts.length,
    fiatCurrency,
    lightning: {
      active: activeLayerFlags.lightning,
      alias: lightningStatus.nodeInfo?.alias,
      balanceSats: lightningBalanceSats,
      channelCount: lightningChannels.length,
      includedInTotal: lightningIncludedInTotal,
      isConnected: lightningStatus.isConnected,
      localBalanceSats: channelLocalSats,
      onchainBalanceSats: lightningOnchainSats,
      remoteBalanceSats: channelRemoteSats
    },
    network: selectedNetwork,
    nostr: {
      active: activeLayerFlags.nostr,
      activeAlias: activeNostrIdentity?.displayName,
      activeNpub: activeNostrIdentity?.npub,
      identityCount: nostrIdentities.length,
      nip46PendingCount: nip46PendingRequests.length,
      nip46SessionCount: nip46Sessions.length,
      relayConnected: activeNostrIdentity?.relayConnected === true
    },
    privacyMode,
    totalBalanceSats,
    txLabels,
    uncreatedLayers,
    watchOnlyBalanceSats
  }
}
