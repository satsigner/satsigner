import { useQuery } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'

import { fetchChainData } from '@/api/explorerChain'
import { useAutoConnection } from '@/hooks/useAutoConnection'
import { useBlockchainStore } from '@/store/blockchain'
import { useSettingsStore } from '@/store/settings'
import type { ExplorerNetwork } from '@/types/ui/dashboard'
import { didLastFetchFail, resolveExplorerNetwork } from '@/utils/dashboardData'

export const CHAIN_TIP_STALE_TIME_MS = 60_000
export const MAINNET_CHAIN_QUERY_PREFIX = [
  'dashboard',
  'explorer',
  'chain',
  'bitcoin'
]

function chainQueryKey(network: ExplorerNetwork, url: string) {
  return ['dashboard', 'explorer', 'chain', network, url]
}

// The chain tip the explorer and converters read: Mainnet unless the user
// picked Signet or Mainnet does not answer. Only public chain data is fetched,
// never wallet addresses.
export function useChainTip() {
  const [selectedNetwork, configs, lastKnownBlockHeight] = useBlockchainStore(
    useShallow((state) => [
      state.selectedNetwork,
      state.configs,
      state.lastKnownBlockHeight
    ])
  )
  const preferredNetwork = useSettingsStore((state) => state.explorerNetwork)

  // Probes Mainnet even while Signet is shown, so the tip returns to Mainnet
  // as soon as it answers again.
  const mainnetServer = configs.bitcoin.server
  const canProbeMainnet =
    preferredNetwork === 'bitcoin' && Boolean(mainnetServer.url)
  const isMainnetAuto = useAutoConnection('bitcoin')
  const mainnetProbe = useQuery({
    enabled: isMainnetAuto && canProbeMainnet,
    queryFn: () => fetchChainData(mainnetServer, 'bitcoin'),
    queryKey: chainQueryKey('bitcoin', mainnetServer.url),
    refetchInterval: (query) =>
      didLastFetchFail(query.state) ? CHAIN_TIP_STALE_TIME_MS : false,
    retry: false,
    staleTime: CHAIN_TIP_STALE_TIME_MS
  })
  const mainnetAvailable =
    Boolean(mainnetServer.url) && !didLastFetchFail(mainnetProbe)
  const { network, isFallback } = resolveExplorerNetwork(
    preferredNetwork,
    mainnetAvailable
  )

  const { server } = configs[network]
  // The store's cached height and fee belong to the wallet's network.
  const isWalletNetwork = network === selectedNetwork

  const isAuto = useAutoConnection(network)
  const chainQuery = useQuery({
    enabled: isAuto && Boolean(server.url),
    queryFn: () => fetchChainData(server, network),
    queryKey: chainQueryKey(network, server.url),
    retry: false,
    staleTime: CHAIN_TIP_STALE_TIME_MS
  })

  const liveHeight = chainQuery.data?.height ?? null
  const cachedHeight =
    isWalletNetwork && lastKnownBlockHeight > 0 ? lastKnownBlockHeight : null

  // On Mainnet both queries share a key, so the second call joins the first.
  async function refetchTip() {
    await Promise.all([
      canProbeMainnet && mainnetProbe.refetch({ cancelRefetch: false }),
      server.url && chainQuery.refetch({ cancelRefetch: false })
    ])
  }

  return {
    chainQuery,
    height: liveHeight ?? cachedHeight,
    isAuto,
    isFallback,
    isWalletNetwork,
    liveHeight,
    network,
    preferredNetwork,
    refetchTip,
    server,
    timestampSec: chainQuery.data?.timestamp ?? null
  }
}
