import { useShallow } from 'zustand/react/shallow'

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
import type { SignerDashboardData, SignerLayerKey } from '@/types/ui/dashboard'

const ALL_SIGNER_LAYERS: SignerLayerKey[] = [
  'bitcoin',
  'ark',
  'ecash',
  'lightning',
  'nostr'
]

export function useSignerDashboardData(): SignerDashboardData {
  const selectedNetwork = useBlockchainStore((state) => state.selectedNetwork)
  const [btcPrice, fiatCurrency] = usePriceStore(
    useShallow((state) => [state.btcPrice, state.fiatCurrency])
  )
  const privacyMode = useSettingsStore((state) => state.privacyMode)

  const accounts = useAccountsStore((state) => state.accounts)
  const unlockedVaults = useAccountVaultSessionStore(
    (state) => state.unlockedVaults
  )
  const [arkAccounts, arkBalances, arkStats] = useArkStore(
    useShallow((state) => [state.accounts, state.balances, state.stats])
  )
  const [ecashAccounts, ecashMints, ecashProofs] = useEcashStore(
    useShallow((state) => [state.accounts, state.mints, state.proofs])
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
    (sum, account) => sum + account.summary.balance,
    0
  )
  const btcWatchOnlyAccounts = accessibleBtcAccounts.filter(
    (account) => account.policyType === 'watchonly'
  )
  const watchOnlyBalanceSats = btcWatchOnlyAccounts.reduce(
    (sum, account) => sum + account.summary.balance,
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

  const networkArkAccounts = arkAccounts.filter(
    (account) => account.network === selectedNetwork
  )
  const arkTotals = {
    needsRefreshSats: 0,
    pendingSats: 0,
    spendableSats: 0,
    vtxoCount: 0
  }
  for (const account of networkArkAccounts) {
    const balance = arkBalances[account.id]
    const stats = arkStats[account.id]
    const pending =
      (balance?.pendingInRoundSats ?? 0) +
      (balance?.pendingBoardSats ?? 0) +
      (balance?.pendingExitSats ?? 0) +
      (balance?.claimableLightningReceiveSats ?? 0)
    arkTotals.needsRefreshSats += balance?.needsRefreshSats ?? 0
    arkTotals.pendingSats += pending
    arkTotals.spendableSats += balance?.spendableSats ?? 0
    arkTotals.vtxoCount += stats?.numberOfVtxos ?? 0
  }

  const ecashTotals = { balanceSats: 0, connectedMints: 0, mintCount: 0 }
  for (const account of ecashAccounts) {
    const proofs = ecashProofs[account.id] ?? []
    const mints = ecashMints[account.id] ?? []
    for (const proof of proofs) {
      ecashTotals.balanceSats += proof.amount
    }
    ecashTotals.connectedMints += mints.filter(
      (mint) => mint.isConnected
    ).length
    ecashTotals.mintCount += mints.length
  }

  const lightningActive = lightningConfig !== null
  const lightningChannels = lightningStatus.channels ?? []
  const lightningBalanceSats = lightningChannels.reduce(
    (sum, channel) => sum + Number(channel.local_balance ?? 0),
    0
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

  const totalBalanceSats =
    btcBalanceSats +
    arkTotals.spendableSats +
    arkTotals.pendingSats +
    ecashTotals.balanceSats +
    lightningBalanceSats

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
      pendingSats: arkTotals.pendingSats,
      spendableSats: arkTotals.spendableSats,
      vtxoCount: arkTotals.vtxoCount
    },
    bitcoin: {
      accountCount: networkBtcAccounts.length,
      active: activeLayerFlags.bitcoin,
      balanceSats: btcBalanceSats,
      mempoolPendingSats: btcMempoolPendingSats,
      syncingCount: btcSyncingCount,
      topAccountName: accessibleBtcAccounts[0]?.name,
      utxoCount: btcUtxoCount,
      watchOnlyCount: btcWatchOnlyAccounts.length
    },
    branta: {
      active: false,
      mode: 'off',
      verifiedCount: 0
    },
    btcPrice,
    calendar: {
      active: false,
      reminders: [],
      upcomingCount: 0
    },
    ecash: {
      accountCount: ecashAccounts.length,
      active: activeLayerFlags.ecash,
      balanceSats: ecashTotals.balanceSats,
      connectedMints: ecashTotals.connectedMints,
      mintCount: ecashTotals.mintCount
    },
    excludedPasswordProtectedCount: lockedBtcAccounts.length,
    fiatCurrency,
    lightning: {
      active: activeLayerFlags.lightning,
      alias: lightningStatus.nodeInfo?.alias,
      balanceSats: lightningBalanceSats,
      channelCount: lightningChannels.length,
      isConnected: lightningStatus.isConnected
    },
    network: selectedNetwork,
    nostr: {
      active: activeLayerFlags.nostr,
      activeAlias: activeNostrIdentity?.displayName,
      identityCount: nostrIdentities.length,
      nip46PendingCount: nip46PendingRequests.length,
      nip46SessionCount: nip46Sessions.length,
      relayConnected: activeNostrIdentity?.relayConnected === true
    },
    privacyMode,
    totalBalanceSats,
    uncreatedLayers,
    watchOnlyBalanceSats
  }
}
