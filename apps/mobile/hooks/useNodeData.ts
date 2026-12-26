import { useQuery } from '@tanstack/react-query'

import {
  fetchBackendServerInfo,
  fetchBitnodesNetworkStats,
  fetchBitnodesNodeInfo
} from '@/api/explorerNode'
import { useAutoConnection } from '@/hooks/useAutoConnection'
import { useExplorerServer } from '@/hooks/useExplorerNetwork'
import {
  retryExplorerQuery,
  withExplorerTimeout
} from '@/utils/explorerTimeout'
import { time } from '@/utils/time'

export function useBackendServerInfo() {
  const { network, server } = useExplorerServer()
  const isAuto = useAutoConnection(network)
  const supportsServerInfo =
    (server.backend === 'electrum' || server.backend === 'rpc') &&
    Boolean(server.url)

  return useQuery({
    enabled: isAuto && supportsServerInfo,
    queryFn: () =>
      withExplorerTimeout(
        fetchBackendServerInfo(
          server.url,
          server.backend,
          network,
          server.rpcCredentials
        ),
        server.url
      ),
    queryKey: [
      'backend-server-info',
      server.url,
      server.backend,
      network,
      server.rpcCredentials?.username
    ],
    retry: retryExplorerQuery,
    staleTime: time.minutes(30)
  })
}

export function useBitnodesNodeInfo(enabled: boolean) {
  const { network, server } = useExplorerServer()
  // Bitnodes indexes mainnet only; don't fire for testnet/signet.
  const isMainnet = network === 'bitcoin'

  return useQuery({
    enabled: enabled && isMainnet && Boolean(server.url),
    queryFn: () => fetchBitnodesNodeInfo(server.url, network),
    queryKey: ['bitnodes-node', server.url, network],
    staleTime: time.hours(1)
  })
}

export function useBitnodesNetworkStats(enabled: boolean) {
  return useQuery({
    enabled,
    queryFn: fetchBitnodesNetworkStats,
    queryKey: ['bitnodes-network'],
    staleTime: time.hours(1)
  })
}
