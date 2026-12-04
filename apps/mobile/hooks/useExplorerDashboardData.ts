import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'

import { fetchChainData } from '@/api/explorerChain'
import { fetchMempoolBasicData } from '@/api/explorerMempool'
import { MS_PER_SECOND } from '@/constants/time'
import { useBlockchainStore } from '@/store/blockchain'
import { useSettingsStore } from '@/store/settings'
import type {
  ExplorerDashboardData,
  ExplorerNetwork
} from '@/types/ui/dashboard'
import {
  computeDifficultySnapshot,
  computeHalvingSnapshot,
  resolveExplorerNetwork
} from '@/utils/dashboardData'

const EXPLORER_STALE_TIME_MS = 60_000
const MEMPOOL_CAPACITY_VBYTES = 300_000_000
const BYTES_PER_MB = 1_000_000

function chainQueryKey(network: ExplorerNetwork, url: string) {
  return ['dashboard', 'explorer', 'chain', network, url]
}

function shortenBlockHash(hash: string | null): string | null {
  if (!hash || hash.length < 14) {
    return hash
  }
  return `${hash.slice(0, 6)}…${hash.slice(-6)}`
}

export function useExplorerDashboardData(): ExplorerDashboardData {
  const [selectedNetwork, configs, lastKnownBlockHeight, nextBlockFee] =
    useBlockchainStore(
      useShallow((state) => [
        state.selectedNetwork,
        state.configs,
        state.lastKnownBlockHeight,
        state.nextBlockFee
      ])
    )

  const preferredNetwork = useSettingsStore((state) => state.explorerNetwork)

  // Probes Mainnet even while Signet is shown, so the explorer returns to
  // Mainnet as soon as it answers again. Only public chain data is fetched.
  const mainnetServer = configs.bitcoin.server
  const mainnetProbe = useQuery({
    enabled: preferredNetwork === 'bitcoin' && Boolean(mainnetServer.url),
    queryFn: () => fetchChainData(mainnetServer, 'bitcoin'),
    queryKey: chainQueryKey('bitcoin', mainnetServer.url),
    retry: false,
    staleTime: EXPLORER_STALE_TIME_MS
  })
  const mainnetAvailable = Boolean(mainnetServer.url) && !mainnetProbe.isError
  const { network, isFallback } = resolveExplorerNetwork(
    preferredNetwork,
    mainnetAvailable
  )

  const { server } = configs[network]
  const hasServerUrl = Boolean(server.url)
  // The store's cached height and fee belong to the wallet's network.
  const isWalletNetwork = network === selectedNetwork

  const chainQuery = useQuery({
    enabled: hasServerUrl,
    queryFn: () => fetchChainData(server, network),
    queryKey: chainQueryKey(network, server.url),
    retry: false,
    staleTime: EXPLORER_STALE_TIME_MS
  })

  const mempoolQuery = useQuery({
    enabled: hasServerUrl,
    queryFn: () =>
      fetchMempoolBasicData(
        server.url,
        server.backend,
        network,
        server.rpcCredentials
      ),
    queryKey: ['dashboard', 'explorer', 'mempool', network, server.url],
    retry: false,
    staleTime: EXPLORER_STALE_TIME_MS
  })

  const liveHeight = chainQuery.data?.height ?? null
  const cachedHeight =
    isWalletNetwork && lastKnownBlockHeight > 0 ? lastKnownBlockHeight : null
  const blockHeight = liveHeight ?? cachedHeight
  const timestampSec = chainQuery.data?.timestamp ?? null
  const minutesSinceBlock =
    timestampSec !== null
      ? Math.max(
          0,
          Math.round((Date.now() / MS_PER_SECOND - timestampSec) / 60)
        )
      : null

  const mempoolData = mempoolQuery.data
  const cachedFee = isWalletNetwork ? nextBlockFee : null
  const fastFee = mempoolData?.fees?.high ?? cachedFee ?? null
  const mediumFee = mempoolData?.fees?.medium ?? null
  const economyFee = mempoolData?.fees?.low ?? null

  const vsize = mempoolData?.vsize ?? null
  const vsizeMb =
    vsize !== null ? Math.round((vsize / BYTES_PER_MB) * 10) / 10 : null
  const fillRatio =
    vsize !== null
      ? Math.min(1, Math.max(0, vsize / MEMPOOL_CAPACITY_VBYTES))
      : 0

  const connected =
    hasServerUrl &&
    !chainQuery.isError &&
    (liveHeight !== null || !chainQuery.isFetched)

  return {
    backend: server.backend,
    blockHashShort: shortenBlockHash(chainQuery.data?.hash ?? null),
    blockHeight,
    connected,
    difficulty: computeDifficultySnapshot(blockHeight),
    fees: {
      economy: economyFee,
      fast: fastFee,
      medium: mediumFee
    },
    halving: computeHalvingSnapshot(blockHeight),
    mempool: {
      fillRatio,
      txCount: mempoolData?.count ?? null,
      vsizeMb
    },
    minutesSinceBlock,
    network,
    networkFallback: isFallback,
    preferredNetwork,
    serverName: server.name,
    serverUrl: server.url
  }
}

export function useExplorerNetworkSelection() {
  const queryClient = useQueryClient()
  const setExplorerNetwork = useSettingsStore(
    (state) => state.setExplorerNetwork
  )

  return function selectExplorerNetwork(network: ExplorerNetwork) {
    setExplorerNetwork(network)
    if (network === 'bitcoin') {
      // Asking for Mainnet again retries it right away instead of waiting
      // for the failed probe to go stale.
      queryClient.resetQueries({
        queryKey: ['dashboard', 'explorer', 'chain', 'bitcoin']
      })
    }
  }
}
