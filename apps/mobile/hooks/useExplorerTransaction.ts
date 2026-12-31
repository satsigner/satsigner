import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import {
  fetchExplorerTransaction,
  fetchExplorerTransactionFromMempool
} from '@/api/explorerTransaction'
import type { ExplorerLoadingPhase } from '@/api/explorerTransaction'
import { useExplorerServer } from '@/hooks/useExplorerNetwork'
import useMempoolOracle from '@/hooks/useMempoolOracle'
import type { ExplorerTransaction } from '@/types/models/ExplorerTransaction'
import {
  retryExplorerQuery,
  withExplorerTimeout
} from '@/utils/explorerTimeout'
import { time } from '@/utils/time'

export type { ExplorerLoadingPhase }

const TXID_LENGTH = 64

export function useExplorerTransaction(txid: string | null) {
  const [loadingPhase, setLoadingPhase] = useState<ExplorerLoadingPhase>(null)
  const [mempoolTx, setMempoolTx] = useState<ExplorerTransaction | null>(null)
  const [mempoolLoading, setMempoolLoading] = useState(false)
  const [mempoolError, setMempoolError] = useState(false)
  const [loadedTxid, setLoadedTxid] = useState<string | null>(null)

  const { network, server } = useExplorerServer()
  const oracle = useMempoolOracle(network)

  const normalizedTxid = txid?.trim().toLowerCase() ?? null

  if (normalizedTxid !== loadedTxid) {
    setLoadedTxid(normalizedTxid)
    setMempoolTx(null)
    setMempoolError(false)
    setMempoolLoading(false)
    setLoadingPhase(null)
  }

  const backendQuery = useQuery({
    enabled: normalizedTxid !== null && normalizedTxid.length === TXID_LENGTH,
    gcTime: 0,
    networkMode: 'always',
    queryFn: () => {
      if (!normalizedTxid) {
        return Promise.reject(new Error('missing_txid'))
      }
      return fetchExplorerTransaction(
        normalizedTxid,
        server.url,
        server.backend,
        network,
        setLoadingPhase,
        server.rpcCredentials
      )
    },
    queryKey: [
      'explorer-transaction',
      normalizedTxid,
      server.url,
      server.backend,
      server.rpcCredentials?.username,
      network
    ],
    retry: retryExplorerQuery,
    staleTime: time.infinity
  })

  async function loadFromMempool() {
    if (!normalizedTxid || normalizedTxid.length !== TXID_LENGTH) {
      return
    }

    setMempoolLoading(true)
    setMempoolError(false)
    setLoadingPhase(
      `Loading ${normalizedTxid.slice(0, 8)}...${normalizedTxid.slice(-8)} from mempool.space`
    )

    try {
      const result = await withExplorerTimeout(
        fetchExplorerTransactionFromMempool(
          normalizedTxid,
          oracle,
          network,
          setLoadingPhase
        ),
        oracle.baseUrl
      )
      setMempoolTx(result)
      setMempoolError(false)
    } catch {
      setMempoolTx(null)
      setMempoolError(true)
    }
    setMempoolLoading(false)
    setLoadingPhase(null)
  }

  const useMempool = mempoolTx !== null
  const isLoading = mempoolLoading || (!useMempool && backendQuery.isLoading)
  const isError =
    mempoolError || (!useMempool && !mempoolLoading && backendQuery.isError)

  function refetch() {
    if (useMempool) {
      return loadFromMempool()
    }
    return backendQuery.refetch()
  }

  return {
    data: mempoolTx ?? backendQuery.data,
    error: backendQuery.error,
    isError,
    isLoading,
    isRefetching: useMempool ? mempoolLoading : backendQuery.isRefetching,
    loadFromMempool,
    loadingPhase: isLoading ? loadingPhase : null,
    mempoolError,
    refetch,
    useMempool
  }
}
