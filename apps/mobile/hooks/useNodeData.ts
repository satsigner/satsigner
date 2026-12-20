import { useQuery } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'

import {
  fetchBackendServerInfo,
  fetchBitnodesNetworkStats,
  fetchBitnodesNodeInfo
} from '@/api/explorerNode'
import { useAutoConnection } from '@/hooks/useAutoConnection'
import { useBlockchainStore } from '@/store/blockchain'
import {
  retryExplorerQuery,
  withExplorerTimeout
} from '@/utils/explorerTimeout'
import { time } from '@/utils/time'

export function useBackendServerInfo() {
  const [selectedNetwork, configs] = useBlockchainStore(
    useShallow((state) => [state.selectedNetwork, state.configs])
  )
  const { server } = configs[selectedNetwork]
  const isAuto = useAutoConnection()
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
          selectedNetwork,
          server.rpcCredentials
        ),
        server.url
      ),
    queryKey: [
      'backend-server-info',
      server.url,
      server.backend,
      selectedNetwork,
      server.rpcCredentials?.username
    ],
    retry: retryExplorerQuery,
    staleTime: time.minutes(30)
  })
}

export function useBitnodesNodeInfo(enabled: boolean) {
  const [selectedNetwork, configs] = useBlockchainStore(
    useShallow((state) => [state.selectedNetwork, state.configs])
  )
  const { server } = configs[selectedNetwork]
  // Bitnodes indexes mainnet only; don't fire for testnet/signet.
  const isMainnet = selectedNetwork === 'bitcoin'

  return useQuery({
    enabled: enabled && isMainnet && Boolean(server.url),
    queryFn: () => fetchBitnodesNodeInfo(server.url, selectedNetwork),
    queryKey: ['bitnodes-node', server.url, selectedNetwork],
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
