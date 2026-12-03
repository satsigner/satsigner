import { useQuery } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'

import { fetchChainData } from '@/api/explorerChain'
import { fetchMempoolBasicData } from '@/api/explorerMempool'
import { MS_PER_SECOND } from '@/constants/time'
import { useBlockchainStore } from '@/store/blockchain'
import type { ExplorerDashboardData } from '@/types/ui/dashboard'
import {
  computeDifficultySnapshot,
  computeHalvingSnapshot
} from '@/utils/dashboardData'

const EXPLORER_STALE_TIME_MS = 60_000
const MEMPOOL_CAPACITY_VBYTES = 300_000_000
const BYTES_PER_MB = 1_000_000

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

  const { server } = configs[selectedNetwork]
  const hasServerUrl = Boolean(server.url)

  const chainQuery = useQuery({
    enabled: hasServerUrl,
    queryFn: () => fetchChainData(server, selectedNetwork),
    queryKey: ['dashboard', 'explorer', 'chain', selectedNetwork, server.url],
    retry: false,
    staleTime: EXPLORER_STALE_TIME_MS
  })

  const mempoolQuery = useQuery({
    enabled: hasServerUrl,
    queryFn: () =>
      fetchMempoolBasicData(
        server.url,
        server.backend,
        selectedNetwork,
        server.rpcCredentials
      ),
    queryKey: ['dashboard', 'explorer', 'mempool', selectedNetwork, server.url],
    retry: false,
    staleTime: EXPLORER_STALE_TIME_MS
  })

  const liveHeight = chainQuery.data?.height ?? null
  const blockHeight =
    liveHeight ?? (lastKnownBlockHeight > 0 ? lastKnownBlockHeight : null)
  const timestampSec = chainQuery.data?.timestamp ?? null
  const minutesSinceBlock =
    timestampSec !== null
      ? Math.max(
          0,
          Math.round((Date.now() / MS_PER_SECOND - timestampSec) / 60)
        )
      : null

  const mempoolData = mempoolQuery.data
  const fastFee = mempoolData?.fees?.high ?? nextBlockFee ?? null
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
    network: selectedNetwork,
    serverName: server.name,
    serverUrl: server.url
  }
}
