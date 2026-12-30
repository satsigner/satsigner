import { useQuery, useQueryClient } from '@tanstack/react-query'

import { fetchMempoolBasicData } from '@/api/explorerMempool'
import { MS_PER_SECOND } from '@/constants/time'
import {
  CHAIN_TIP_STALE_TIME_MS,
  MAINNET_CHAIN_QUERY_PREFIX,
  useChainTip
} from '@/hooks/useChainTip'
import { useNow } from '@/hooks/useNow'
import { useBlockchainStore } from '@/store/blockchain'
import { useSettingsStore } from '@/store/settings'
import type {
  ExplorerDashboardData,
  ExplorerNetwork
} from '@/types/ui/dashboard'
import {
  computeDifficultySnapshot,
  computeHalvingSnapshot
} from '@/utils/dashboardData'
import { getServerPrivacy } from '@/utils/serverPrivacy'

const MEMPOOL_CAPACITY_VBYTES = 300_000_000
const BYTES_PER_MB = 1_000_000

function shortenBlockHash(hash: string | null): string | null {
  if (!hash || hash.length < 14) {
    return hash
  }
  return `${hash.slice(0, 6)}…${hash.slice(-6)}`
}

export function useExplorerDashboardData() {
  const nextBlockFee = useBlockchainStore((state) => state.nextBlockFee)
  const nowMs = useNow()
  const {
    chainQuery,
    height: blockHeight,
    isAuto,
    isFallback,
    isWalletNetwork,
    liveHeight,
    network,
    preferredNetwork,
    refetchTip,
    server,
    timestampSec
  } = useChainTip()
  const hasServerUrl = Boolean(server.url)

  const mempoolQuery = useQuery({
    enabled: isAuto && hasServerUrl,
    queryFn: () =>
      fetchMempoolBasicData(
        server.url,
        server.backend,
        network,
        server.rpcCredentials
      ),
    queryKey: ['dashboard', 'explorer', 'mempool', network, server.url],
    retry: false,
    staleTime: CHAIN_TIP_STALE_TIME_MS
  })

  const minutesSinceBlock =
    timestampSec !== null
      ? Math.max(0, Math.round((nowMs / MS_PER_SECOND - timestampSec) / 60))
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
      : null

  const connected =
    hasServerUrl &&
    !chainQuery.isError &&
    (liveHeight !== null || (isAuto && !chainQuery.isFetched))

  async function refetch() {
    await Promise.all([refetchTip(), hasServerUrl && mempoolQuery.refetch()])
  }

  const data: ExplorerDashboardData = {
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
    serverPrivacy: getServerPrivacy(server),
    serverUrl: server.url
  }

  return {
    data,
    isFetching: chainQuery.isFetching || mempoolQuery.isFetching,
    refetch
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
        queryKey: MAINNET_CHAIN_QUERY_PREFIX
      })
    }
  }
}
