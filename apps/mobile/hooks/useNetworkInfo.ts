import { useQuery } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'

import type { MempoolOracle } from '@/api/blockchain'
import ElectrumClient, { closeElectrumClientQuietly } from '@/api/electrum'
import Esplora from '@/api/esplora'
import { fetchBackendNextBlockFee } from '@/api/explorerMempool'
import BitcoinRpc from '@/api/rpc'
import { useAutoConnection } from '@/hooks/useAutoConnection'
import useMempoolOracle from '@/hooks/useMempoolOracle'
import { useBlockchainStore } from '@/store/blockchain'
import type {
  Backend,
  Network,
  RpcCredentials
} from '@/types/settings/blockchain'

export type BlockHeightSource = 'backend' | 'mempool'
type FeeSource = 'backend' | 'mempool'

const REFETCH_INTERVAL_MS = 30_000

type NetworkInfoResult = {
  blockHeight: number | null
  blockHeightSource: BlockHeightSource
  fee: number | null
  feeSource: FeeSource | null
}

async function fetchNetworkInfo(
  network: Network,
  serverUrl: string,
  serverBackend: Backend,
  oracle: MempoolOracle,
  rpcCredentials?: RpcCredentials
): Promise<NetworkInfoResult> {
  let height: number | null = null
  let source: BlockHeightSource = 'mempool'

  if (serverBackend === 'rpc' && serverUrl) {
    try {
      const rpc = new BitcoinRpc(
        serverUrl,
        rpcCredentials?.username ?? '',
        rpcCredentials?.password ?? '',
        'explorer'
      )
      height = await rpc.getBlockCount()
      source = 'backend'
    } catch {
      // fall through to mempool
    }
  } else if (serverBackend === 'esplora' && serverUrl) {
    try {
      const esplora = new Esplora(serverUrl, 'explorer')
      const rawHeight = await esplora.getLatestBlockHeight()
      height = Number(rawHeight)
      source = 'backend'
    } catch {
      // fall through to mempool
    }
  } else if (serverBackend === 'electrum' && serverUrl) {
    let client: ElectrumClient | null = null
    try {
      client = ElectrumClient.fromUrl(serverUrl, network, 'explorer')
      await client.init()
      const tip = await client.subscribeToBlockHeaders()
      if (tip?.height) {
        height = tip.height
        source = 'backend'
      }
    } catch {
      // fall through to mempool
    } finally {
      closeElectrumClientQuietly(client)
    }
  }

  const backendFee = await fetchBackendNextBlockFee(
    serverUrl,
    serverBackend,
    network,
    rpcCredentials
  )

  let fee = backendFee
  let feeSource: FeeSource | null = backendFee !== null ? 'backend' : null

  try {
    const needsHeight = height === null
    const needsFee = fee === null
    const [mempoolHeight, fees] = await Promise.all([
      needsHeight ? oracle.getCurrentBlockHeight() : Promise.resolve(null),
      needsFee ? oracle.getMemPoolFees() : Promise.resolve(null)
    ])
    if (height === null && typeof mempoolHeight === 'number') {
      height = mempoolHeight
      source = 'mempool'
    }
    if (fee === null && fees?.high !== null && fees?.high !== undefined) {
      fee = fees.high
      feeSource = 'mempool'
    }
  } catch {
    // backend height/fee kept
  }

  return {
    blockHeight: height,
    blockHeightSource: height !== null ? source : 'mempool',
    fee,
    feeSource
  }
}

/** Keeps the fee and tip only while their network is still the selected one. */
export function storeNetworkInfo(
  network: Network,
  { blockHeight, fee }: Pick<NetworkInfoResult, 'blockHeight' | 'fee'>
) {
  const { selectedNetwork, setLastKnownBlockHeight, setNextBlockFee } =
    useBlockchainStore.getState()
  if (selectedNetwork !== network) {
    return
  }
  if (fee !== null) {
    setNextBlockFee(Math.round(fee))
  }
  if (blockHeight !== null) {
    setLastKnownBlockHeight(blockHeight)
  }
}

export function useNetworkInfo() {
  const [selectedNetwork, configsMempool, configs] = useBlockchainStore(
    useShallow((state) => [
      state.selectedNetwork,
      state.configsMempool,
      state.configs
    ])
  )

  const nextBlockFee = useBlockchainStore((state) => state.nextBlockFee)

  const { server } = configs[selectedNetwork]
  const mempoolUrl = configsMempool[selectedNetwork]
  const oracle = useMempoolOracle(selectedNetwork)

  const isAuto = useAutoConnection()

  const { data, isFetching, refetch } = useQuery({
    enabled: isAuto,
    gcTime: 0,
    queryFn: async () => {
      const result = await fetchNetworkInfo(
        selectedNetwork,
        server.url,
        server.backend,
        oracle,
        server.rpcCredentials
      )
      storeNetworkInfo(selectedNetwork, result)
      return result
    },
    queryKey: [
      'networkInfo',
      selectedNetwork,
      server.url,
      server.backend,
      mempoolUrl,
      server.rpcCredentials?.username,
      server.rpcCredentials?.password
    ],
    refetchInterval: REFETCH_INTERVAL_MS,
    refetchIntervalInBackground: true
  })

  return {
    blockHeight: data?.blockHeight ?? null,
    blockHeightSource: data?.blockHeightSource ?? 'mempool',
    feeSource: data?.feeSource ?? null,
    isFetchingNetworkInfo: isFetching,
    nextBlockFee,
    refetchNetworkInfo: refetch
  }
}
