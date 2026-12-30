import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import {
  fetchExplorerAddressFromBackend,
  fetchExplorerAddressFromMempool
} from '@/api/explorerAddress'
import { useExplorerServer } from '@/hooks/useExplorerNetwork'
import useMempoolOracle from '@/hooks/useMempoolOracle'
import { matchAddressNetwork } from '@/utils/bitcoin'
import { getExplorerCapability } from '@/utils/explorerCapabilities'
import { retryExplorerQuery } from '@/utils/explorerTimeout'
import { time } from '@/utils/time'

export function useExplorerAddress(address: string | null) {
  const { network, server } = useExplorerServer()
  const oracle = useMempoolOracle(network)
  const [useMempool, setUseMempool] = useState(false)
  const [mempoolForAddress, setMempoolForAddress] = useState<string | null>(
    null
  )

  const capability = getExplorerCapability(server.backend, 'addressHistory')
  const backendSupported = capability.available
  const trimmed = address?.trim() ?? ''
  const addressNetworkMatch = matchAddressNetwork(trimmed, network)
  const isValidAddress = addressNetworkMatch === 'match'
  const mempoolEnabled = useMempool && mempoolForAddress === trimmed
  const enabled = isValidAddress && (backendSupported || mempoolEnabled)
  const needsMempool = isValidAddress && !backendSupported && !mempoolEnabled

  const query = useQuery({
    enabled,
    queryFn: () => {
      if (mempoolEnabled) {
        return fetchExplorerAddressFromMempool(trimmed, oracle)
      }
      return fetchExplorerAddressFromBackend(
        trimmed,
        server.url,
        server.backend,
        network,
        server.rpcCredentials
      )
    },
    queryKey: [
      'explorer-address',
      trimmed,
      server.backend,
      server.url,
      mempoolEnabled,
      network
    ],
    retry: retryExplorerQuery,
    staleTime: time.minutes(2)
  })

  function loadFromMempool() {
    if (!trimmed) {
      return
    }
    setMempoolForAddress(trimmed)
    setUseMempool(true)
  }

  return {
    ...query,
    address: trimmed,
    addressNetworkMatch,
    backendSupported,
    capability,
    loadFromMempool,
    needsMempool,
    server,
    useMempool: mempoolEnabled
  }
}
