import { useQuery } from '@tanstack/react-query'

import {
  fetchMempoolBasicData,
  fetchMempoolExtendedData
} from '@/api/explorerMempool'
import { useAutoConnection } from '@/hooks/useAutoConnection'
import {
  useExplorerNetwork,
  useExplorerServer
} from '@/hooks/useExplorerNetwork'
import useMempoolOracle from '@/hooks/useMempoolOracle'
import {
  retryExplorerQuery,
  withExplorerTimeout
} from '@/utils/explorerTimeout'
import { time } from '@/utils/time'

export function useMempoolBasicData() {
  const { network, server } = useExplorerServer()
  const isAuto = useAutoConnection(network)

  return useQuery({
    enabled: isAuto,
    queryFn: () =>
      withExplorerTimeout(
        fetchMempoolBasicData(
          server.url,
          server.backend,
          network,
          server.rpcCredentials
        ),
        server.url
      ),
    queryKey: [
      'mempool-basic',
      server.url,
      server.backend,
      network,
      server.rpcCredentials?.username
    ],
    retry: retryExplorerQuery,
    staleTime: time.minutes(2)
  })
}

export function useMempoolExtendedData(enabled: boolean) {
  const network = useExplorerNetwork()
  const oracle = useMempoolOracle(network)

  return useQuery({
    enabled,
    queryFn: () =>
      withExplorerTimeout(fetchMempoolExtendedData(oracle), oracle.baseUrl),
    queryKey: ['mempool-extended', network],
    retry: retryExplorerQuery,
    staleTime: time.minutes(2)
  })
}
