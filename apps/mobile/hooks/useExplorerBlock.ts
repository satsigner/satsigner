import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import {
  fetchExplorerBlock,
  fetchExplorerBlockFromMempool
} from '@/api/explorerBlock'
import { useExplorerServer } from '@/hooks/useExplorerNetwork'
import { useExplorerTipHeight } from '@/hooks/useExplorerTipHeight'
import useMempoolOracle from '@/hooks/useMempoolOracle'
import {
  retryExplorerQuery,
  withExplorerTimeout
} from '@/utils/explorerTimeout'
import { time } from '@/utils/time'

export function useExplorerBlock(height: number | null) {
  const { network, server } = useExplorerServer()
  const { url: backendUrl, backend, rpcCredentials } = server
  const oracle = useMempoolOracle(network)
  const [useMempool, setUseMempool] = useState(false)
  const [mempoolForHeight, setMempoolForHeight] = useState<number | null>(null)

  const ready = height !== null && Number.isInteger(height) && height >= 0
  const resolvedHeight = ready ? height : null
  const mempoolEnabled = useMempool && mempoolForHeight === resolvedHeight

  const tipQuery = useExplorerTipHeight(ready)

  const query = useQuery({
    enabled: resolvedHeight !== null,
    queryFn: () => {
      if (resolvedHeight === null) {
        throw new Error('Block height is required')
      }
      if (mempoolEnabled) {
        return withExplorerTimeout(
          fetchExplorerBlockFromMempool(resolvedHeight, oracle),
          oracle.baseUrl
        )
      }
      return withExplorerTimeout(
        fetchExplorerBlock(backendUrl, backend, resolvedHeight, rpcCredentials),
        backendUrl
      )
    },
    queryKey: [
      'explorer-block',
      resolvedHeight,
      backend,
      backendUrl,
      mempoolEnabled,
      network
    ],
    retry: retryExplorerQuery,
    staleTime: time.minutes(2)
  })

  function loadFromMempool() {
    if (resolvedHeight === null) {
      return
    }
    setMempoolForHeight(resolvedHeight)
    setUseMempool(true)
  }

  return {
    ...query,
    backend,
    height: resolvedHeight,
    loadFromMempool,
    maxBlockHeight: tipQuery.data ?? null,
    ready,
    server,
    useMempool: mempoolEnabled
  }
}
