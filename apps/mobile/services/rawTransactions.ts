import ElectrumClient from '@/api/electrum'
import Esplora from '@/api/esplora'
import BitcoinRpc from '@/api/rpc'
import type { Server } from '@/types/settings/blockchain'

async function fetchRawTransactionsViaElectrum(
  txids: string[],
  server: Server
): Promise<string[]> {
  const client = await ElectrumClient.initClientFromUrl(
    server.url,
    server.network
  )
  try {
    return await client.getTransactions(txids)
  } finally {
    client.close()
  }
}

function fetchRawTransactions(
  txids: string[],
  server: Server
): Promise<string[]> {
  if (server.backend === 'electrum') {
    return fetchRawTransactionsViaElectrum(txids, server)
  }
  if (server.backend === 'esplora') {
    const esplora = new Esplora(server.url)
    return Promise.all(txids.map((txid) => esplora.getTxHex(txid)))
  }
  const rpc = new BitcoinRpc(
    server.url,
    server.rpcCredentials?.username ?? '',
    server.rpcCredentials?.password ?? ''
  )
  return Promise.all(txids.map((txid) => rpc.getRawTransactionHex(txid)))
}

export { fetchRawTransactions }
