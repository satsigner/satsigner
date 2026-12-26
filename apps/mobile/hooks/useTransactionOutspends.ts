import { useQuery } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'

import { fetchTransactionOutspends } from '@/api/transactionOutspends'
import type { TransactionOutspend } from '@/api/transactionOutspends'
import { useBlockchainStore } from '@/store/blockchain'
import type { Network } from '@/types/settings/blockchain'

type UseTransactionOutspendsParams = {
  enabled?: boolean
  network?: Network
  outputs: { address: string; vout: number }[]
  txid: string
}

function useTransactionOutspends({
  enabled = true,
  network,
  outputs,
  txid
}: UseTransactionOutspendsParams) {
  const [txNetwork, configs] = useBlockchainStore(
    useShallow((state) => [network ?? state.selectedNetwork, state.configs])
  )
  const { server } = configs[txNetwork]
  const pendingKey = outputs
    .map((output) => `${output.vout}:${output.address}`)
    .toSorted()
    .join('|')

  return useQuery<Map<number, TransactionOutspend>, Error>({
    enabled: enabled && Boolean(txid) && outputs.length > 0,
    queryFn: () => fetchTransactionOutspends(server, txid, outputs),
    queryKey: [
      'transaction-outspends',
      txNetwork,
      server.backend,
      server.url,
      txid,
      pendingKey
    ],
    staleTime: 30_000
  })
}

export { useTransactionOutspends }
