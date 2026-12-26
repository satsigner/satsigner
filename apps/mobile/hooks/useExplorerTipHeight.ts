import { useQuery } from '@tanstack/react-query'

import { fetchExplorerTipHeight } from '@/api/explorerBlock'
import { useAutoConnection } from '@/hooks/useAutoConnection'
import { useExplorerServer } from '@/hooks/useExplorerNetwork'
import {
  retryExplorerQuery,
  withExplorerTimeout
} from '@/utils/explorerTimeout'
import { time } from '@/utils/time'

export function useExplorerTipHeight(enabled = true) {
  const { network, server } = useExplorerServer()
  const isAuto = useAutoConnection(network)

  return useQuery({
    enabled: enabled && isAuto && Boolean(server.url),
    queryFn: () =>
      withExplorerTimeout(
        fetchExplorerTipHeight(
          server.url,
          server.backend,
          server.rpcCredentials
        ),
        server.url
      ),
    queryKey: ['explorer-tip-height', server.backend, server.url, network],
    retry: retryExplorerQuery,
    staleTime: time.minutes(1)
  })
}
