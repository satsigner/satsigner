import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { fetchExplorerBlockVizFromMempool } from '@/api/explorerBlockViz'
import { useExplorerNetwork } from '@/hooks/useExplorerNetwork'
import useMempoolOracle from '@/hooks/useMempoolOracle'
import { time } from '@/utils/time'

export function useExplorerBlockViz(height: number | null) {
  const network = useExplorerNetwork()
  const oracle = useMempoolOracle(network)
  const [enabledForHeight, setEnabledForHeight] = useState<number | null>(null)

  const enabled =
    typeof height === 'number' && height > 0 && enabledForHeight === height

  const query = useQuery({
    enabled,
    queryFn: () => {
      if (typeof height !== 'number') {
        throw new TypeError('missing_height')
      }
      return fetchExplorerBlockVizFromMempool(height, oracle)
    },
    queryKey: ['explorer-block-viz', height, network],
    staleTime: time.minutes(10)
  })

  function loadFromMempool() {
    if (typeof height !== 'number' || height <= 0) {
      return
    }
    setEnabledForHeight(height)
  }

  return {
    ...query,
    loadFromMempool,
    loaded: enabled
  }
}
