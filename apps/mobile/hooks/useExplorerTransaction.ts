import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import type { MempoolOracle } from '@/api/blockchain'
import ElectrumClient from '@/api/electrum'
import Esplora from '@/api/esplora'
import BitcoinRpc from '@/api/rpc'
import useMempoolOracle from '@/hooks/useMempoolOracle'
import { useBlockchainStore } from '@/store/blockchain'
import type {
  ExplorerTransaction,
  ExplorerTxInput,
  ExplorerTxOutput
} from '@/types/models/ExplorerTransaction'
import type {
  Backend,
  Network,
  RpcCredentials
} from '@/types/settings/blockchain'
import {
  retryExplorerQuery,
  withExplorerTimeout
} from '@/utils/explorerTimeout'
import { explorerTxFromHex } from '@/utils/explorerTxFromHex'
import { time } from '@/utils/time'
import { weightToVsize } from '@/utils/transaction'

export type ExplorerLoadingPhase = string | null

const TXID_LENGTH = 64

async function fetchFromElectrum(
  txid: string,
  url: string,
  network: Network,
  onPhase: (phase: ExplorerLoadingPhase) => void
): Promise<ExplorerTransaction> {
  const shortUrl =
    url.length > 40 ? `${url.slice(0, 20)}...${url.slice(-12)}` : url
  onPhase(`Connecting to ${shortUrl}`)
  const client = await ElectrumClient.initClientFromUrl(
    url,
    'bitcoin',
    'explorer'
  )
  try {
    onPhase(`Loading ${txid.slice(0, 8)}...${txid.slice(-8)}`)
    const hex = await client.getTransactionRaw(txid)
    return explorerTxFromHex(hex, network)
  } finally {
    client.close()
  }
}

async function fetchFromEsplora(
  txid: string,
  url: string,
  onPhase: (phase: ExplorerLoadingPhase) => void
): Promise<ExplorerTransaction> {
  const shortUrl =
    url.length > 40 ? `${url.slice(0, 20)}...${url.slice(-12)}` : url
  onPhase(`Loading ${txid.slice(0, 8)}...${txid.slice(-8)} from ${shortUrl}`)
  const esplora = new Esplora(url, 'explorer')
  const [tx, hexResult] = await Promise.all([
    esplora.getTxInfo(txid),
    esplora.getTxHex(txid).catch(() => null)
  ])

  const inputs: ExplorerTxInput[] = tx.vin.map((inp) => ({
    address: inp.prevout?.scriptpubkey_address,
    isCoinbase: inp.is_coinbase,
    prevTxid: inp.txid,
    prevVout: inp.vout,
    scriptSig: inp.scriptsig ?? '',
    sequence: inp.sequence,
    value: inp.prevout?.value,
    witness: inp.witness ?? []
  }))

  const outputs: ExplorerTxOutput[] = tx.vout.map((out, i) => ({
    address: out.scriptpubkey_address,
    index: i,
    script: out.scriptpubkey ?? '',
    value: out.value
  }))

  return {
    hex: hexResult?.trim() || undefined,
    inputs,
    isCoinbase: tx.vin[0]?.is_coinbase ?? false,
    isSegwit: tx.vin.some((inp) => inp.witness && inp.witness.length > 0),
    locktime: tx.locktime,
    outputs,
    size: tx.size,
    txid: tx.txid,
    version: tx.version,
    vsize: weightToVsize(tx.weight),
    weight: tx.weight
  }
}

async function fetchFromRpc(
  txid: string,
  url: string,
  network: Network,
  rpcCredentials: RpcCredentials | undefined,
  onPhase: (phase: ExplorerLoadingPhase) => void
): Promise<ExplorerTransaction> {
  const shortUrl =
    url.length > 40 ? `${url.slice(0, 20)}...${url.slice(-12)}` : url
  onPhase(`Loading ${txid.slice(0, 8)}...${txid.slice(-8)} from ${shortUrl}`)
  const rpc = new BitcoinRpc(
    url,
    rpcCredentials?.username ?? '',
    rpcCredentials?.password ?? '',
    'explorer'
  )
  const hex = await rpc.getRawTransactionHex(txid)
  return explorerTxFromHex(hex, network)
}

async function fetchFromMempool(
  txid: string,
  oracle: Pick<MempoolOracle, 'baseUrl' | 'getTransactionHex'>,
  network: Network,
  onPhase: (phase: ExplorerLoadingPhase) => void
): Promise<ExplorerTransaction> {
  onPhase(`Loading ${txid.slice(0, 8)}...${txid.slice(-8)} from mempool.space`)

  // Prefer JSON (confirmed txs) so we avoid hex decode when possible.
  try {
    return await fetchFromEsplora(txid, oracle.baseUrl, onPhase)
  } catch {
    // Unconfirmed / schema mismatch: fall back to raw hex.
  }

  try {
    const hex = await oracle.getTransactionHex(txid)
    return explorerTxFromHex(hex, network)
  } catch {
    const esplora = new Esplora(oracle.baseUrl, 'explorer')
    const hex = await esplora.getTxHex(txid)
    return explorerTxFromHex(hex, network)
  }
}

function fetchTransaction(
  txid: string,
  url: string,
  backend: Backend,
  network: Network,
  onPhase: (phase: ExplorerLoadingPhase) => void,
  rpcCredentials?: RpcCredentials
): Promise<ExplorerTransaction> {
  if (backend === 'electrum') {
    return withExplorerTimeout(
      fetchFromElectrum(txid, url, network, onPhase),
      url
    )
  }
  if (backend === 'rpc') {
    return withExplorerTimeout(
      fetchFromRpc(txid, url, network, rpcCredentials, onPhase),
      url
    )
  }
  return withExplorerTimeout(fetchFromEsplora(txid, url, onPhase), url)
}

export function useExplorerTransaction(txid: string | null) {
  const [loadingPhase, setLoadingPhase] = useState<ExplorerLoadingPhase>(null)
  const [mempoolTx, setMempoolTx] = useState<ExplorerTransaction | null>(null)
  const [mempoolLoading, setMempoolLoading] = useState(false)
  const [mempoolError, setMempoolError] = useState(false)
  const [loadedTxid, setLoadedTxid] = useState<string | null>(null)

  const [selectedNetwork, configs] = useBlockchainStore(
    useShallow((state) => [state.selectedNetwork, state.configs])
  )
  const { server } = configs[selectedNetwork]
  const oracle = useMempoolOracle(selectedNetwork)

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
      return fetchTransaction(
        normalizedTxid,
        server.url,
        server.backend,
        selectedNetwork,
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
      selectedNetwork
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
        fetchFromMempool(
          normalizedTxid,
          oracle,
          selectedNetwork,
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

  return {
    data: mempoolTx ?? backendQuery.data,
    error: backendQuery.error,
    isError,
    isLoading,
    loadFromMempool,
    loadingPhase: isLoading ? loadingPhase : null,
    mempoolError,
    useMempool
  }
}
