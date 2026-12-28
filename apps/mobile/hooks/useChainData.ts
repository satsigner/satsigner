import { useQuery } from '@tanstack/react-query'

import { fetchChainData } from '@/api/explorerChain'
import { useAutoConnection } from '@/hooks/useAutoConnection'
import { useExplorerServer } from '@/hooks/useExplorerNetwork'
import {
  retryExplorerQuery,
  withExplorerTimeout
} from '@/utils/explorerTimeout'
import { time } from '@/utils/time'

export function useChainData() {
  const { network, server } = useExplorerServer()
  const isAuto = useAutoConnection(network)

  return useQuery({
    enabled: isAuto,
    queryFn: () =>
      withExplorerTimeout(fetchChainData(server, network), server.url),
    queryKey: [
      'chain-data',
      server.url,
      server.backend,
      network,
      server.rpcCredentials?.username
    ],
    retry: retryExplorerQuery,
    staleTime: time.minutes(1)
  })
}
