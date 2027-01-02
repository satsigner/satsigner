import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import {
  fetchExplorerAddressTxDetailsFromBackend,
  fetchExplorerAddressTxDetailsFromMempool
} from '@/api/explorerAddress'
import { useExplorerServer } from '@/hooks/useExplorerNetwork'
import { useExplorerTipHeight } from '@/hooks/useExplorerTipHeight'
import useMempoolOracle from '@/hooks/useMempoolOracle'
import { useBlockchainStore } from '@/store/blockchain'
import { time } from '@/utils/time'

type UseExplorerAddressTxDetailsArgs = {
  address: string | null
  txids: string[]
  /** Confirmation height per txid, when already known from the address load. */
  heightByTxid?: Record<string, number>
  /** Prefer mempool when the address itself was loaded from mempool.space. */
  preferMempool?: boolean
}

export function useExplorerAddressTxDetails({
  address,
  txids,
  heightByTxid,
  preferMempool = false
}: UseExplorerAddressTxDetailsArgs) {
  const { network, server } = useExplorerServer()
  const oracle = useMempoolOracle(network)
  const [requested, setRequested] = useState(false)
  const [useMempool, setUseMempool] = useState(false)

  const trimmed = address?.trim() ?? ''
  const ready = trimmed.length > 20
  const mempoolEnabled = useMempool || preferMempool

  const tipQuery = useExplorerTipHeight(ready && requested)
  const walletTipHeight = useBlockchainStore((state) =>
    state.selectedNetwork === network ? state.lastKnownBlockHeight : 0
  )

  const query = useQuery({
    enabled: ready && requested,
    queryFn: () => {
      if (mempoolEnabled) {
        return fetchExplorerAddressTxDetailsFromMempool(trimmed, oracle)
      }
      return fetchExplorerAddressTxDetailsFromBackend(
        trimmed,
        server.url,
        server.backend,
        network,
        txids,
        heightByTxid
      )
    },
    queryKey: [
      'explorer-address-tx-details',
      trimmed,
      server.backend,
      server.url,
      mempoolEnabled,
      network,
      txids.slice(0, 50).join(',')
    ],
    retry: false,
    staleTime: time.minutes(2)
  })

  function loadDetails() {
    if (!trimmed) {
      return
    }
    setRequested(true)
  }

  function loadDetailsFromMempool() {
    if (!trimmed) {
      return
    }
    setUseMempool(true)
    setRequested(true)
  }

  return {
    ...query,
    loadDetails,
    loadDetailsFromMempool,
    requested,
    tipHeight: tipQuery.data ?? walletTipHeight,
    useMempool: mempoolEnabled
  }
}
