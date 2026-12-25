import { z } from 'zod'

import type { MempoolOracle } from '@/api/blockchain'
import ElectrumClient from '@/api/electrum'
import Esplora from '@/api/esplora'
import { ESPLORA_ADDRESS_TXS_PER_REQUEST } from '@/constants/esplora'
import type {
  ExplorerAddressData,
  ExplorerAddressUtxo
} from '@/types/explorer/address'
import { EsploraTxSchema } from '@/types/models/Esplora'
import type { Transaction } from '@/types/models/Transaction'
import type {
  Backend,
  Network,
  RpcCredentials
} from '@/types/settings/blockchain'
import { mapEsploraTxToAddressTransaction } from '@/utils/explorerAddressTx'
import { isRecord } from '@/utils/object'

const AddressStatsSchema = z.object({
  funded_txo_count: z.number().optional(),
  funded_txo_sum: z.number(),
  spent_txo_count: z.number().optional(),
  spent_txo_sum: z.number()
})

type AddressStats = z.infer<typeof AddressStatsSchema>

function balanceFromStats(stats: AddressStats | undefined): number {
  if (!stats) {
    return 0
  }
  return Math.max(0, stats.funded_txo_sum - stats.spent_txo_sum)
}

// Signed like Electrum's unconfirmed balance: a mempool spend of confirmed
// coins makes it negative.
function mempoolDeltaFromStats(stats: AddressStats | undefined): number {
  if (!stats) {
    return 0
  }
  return stats.funded_txo_sum - stats.spent_txo_sum
}

function parseAddressStats(raw: unknown): AddressStats | undefined {
  const stats = AddressStatsSchema.safeParse(raw)
  return stats.success ? stats.data : undefined
}

function sumOptionalCounts(a?: number, b?: number): number | undefined {
  if (a === undefined && b === undefined) {
    return undefined
  }
  return (a ?? 0) + (b ?? 0)
}

function parseAddressSummary(raw: unknown): {
  confirmed: number
  unconfirmed: number
  fundedTxoCount?: number
  spentTxoCount?: number
} {
  if (!isRecord(raw)) {
    return { confirmed: 0, unconfirmed: 0 }
  }

  const chainStats = parseAddressStats(raw.chain_stats)
  const mempoolStats = parseAddressStats(raw.mempool_stats)

  return {
    confirmed: balanceFromStats(chainStats),
    fundedTxoCount: sumOptionalCounts(
      chainStats?.funded_txo_count,
      mempoolStats?.funded_txo_count
    ),
    spentTxoCount: sumOptionalCounts(
      chainStats?.spent_txo_count,
      mempoolStats?.spent_txo_count
    ),
    unconfirmed: mempoolDeltaFromStats(mempoolStats)
  }
}

function extractTxids(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return []
  }
  return raw
    .map((tx) =>
      tx &&
      typeof tx === 'object' &&
      'txid' in tx &&
      typeof tx.txid === 'string'
        ? tx.txid
        : null
    )
    .filter((txid): txid is string => txid !== null)
}

async function fetchAddressSummary(
  url: string,
  address: string
): Promise<{
  confirmed: number
  unconfirmed: number
  fundedTxoCount?: number
  spentTxoCount?: number
}> {
  const esplora = new Esplora(url, 'explorer')
  const raw = await esplora.getAddress(address)
  return parseAddressSummary(raw)
}

async function fetchRecentTxids(
  url: string,
  address: string
): Promise<string[]> {
  const esplora = new Esplora(url, 'explorer')
  // First page only — full history can be tens of thousands of txs.
  const raw = await esplora.getAddressTxsPage(address)
  return extractTxids(raw)
}

async function fetchUtxosBestEffort(
  url: string,
  address: string
): Promise<ExplorerAddressUtxo[]> {
  try {
    const esplora = new Esplora(url, 'explorer')
    const utxos = await esplora.getAddressUtxos(address)
    return utxos.map((utxo) => ({
      height: utxo.status.block_height,
      txid: utxo.txid,
      value: utxo.value,
      vout: utxo.vout
    }))
  } catch {
    // Mempool/Esplora reject addresses with >500 UTXOs.
    return []
  }
}

async function fromElectrum(
  address: string,
  url: string,
  network: Network
): Promise<ExplorerAddressData> {
  const client = ElectrumClient.fromUrl(url, network, 'explorer')
  try {
    await client.init()
    const [balance, utxos, txs] = await Promise.all([
      client.getAddressBalance(address),
      client.getAddressUtxos(address),
      client.getAddressTransactions(address)
    ])
    const heightByTxid: Record<string, number> = {}
    for (const tx of txs) {
      heightByTxid[tx.tx_hash] = tx.height
    }
    return {
      address,
      confirmed: balance.confirmed,
      heightByTxid,
      source: 'backend',
      txids: txs.map((tx) => tx.tx_hash),
      unconfirmed: balance.unconfirmed,
      utxos: utxos.map((utxo) => ({
        height: utxo.height,
        txid: utxo.tx_hash,
        value: utxo.value,
        vout: utxo.tx_pos
      }))
    }
  } finally {
    client.close()
  }
}

async function fromEsplora(
  address: string,
  url: string
): Promise<ExplorerAddressData> {
  const [summary, txids, utxos] = await Promise.all([
    fetchAddressSummary(url, address),
    fetchRecentTxids(url, address).catch((): string[] => []),
    fetchUtxosBestEffort(url, address)
  ])

  return {
    address,
    confirmed: summary.confirmed,
    fundedTxoCount: summary.fundedTxoCount,
    source: 'backend',
    spentTxoCount: summary.spentTxoCount,
    txids,
    unconfirmed: summary.unconfirmed,
    utxos
  }
}

export function fetchExplorerAddressFromBackend(
  address: string,
  url: string,
  backend: Backend,
  network: Network,
  _rpcCredentials?: RpcCredentials
): Promise<ExplorerAddressData> {
  if (backend === 'electrum') {
    return fromElectrum(address, url, network)
  }
  if (backend === 'esplora') {
    return fromEsplora(address, url)
  }
  return Promise.reject(new Error('rpc_unsupported'))
}

export async function fetchExplorerAddressFromMempool(
  address: string,
  oracle: Pick<MempoolOracle, 'baseUrl'>
): Promise<ExplorerAddressData> {
  const url = oracle.baseUrl
  const [summary, txids, utxos] = await Promise.all([
    fetchAddressSummary(url, address),
    fetchRecentTxids(url, address).catch((): string[] => []),
    fetchUtxosBestEffort(url, address)
  ])

  return {
    address,
    confirmed: summary.confirmed,
    fundedTxoCount: summary.fundedTxoCount,
    source: 'mempool',
    spentTxoCount: summary.spentTxoCount,
    txids,
    unconfirmed: summary.unconfirmed,
    utxos
  }
}

async function fetchEsploraAddressTxDetails(
  url: string,
  address: string
): Promise<Transaction[]> {
  const esplora = new Esplora(url, 'explorer')
  const raw = await esplora.getAddressTxsPage(address)
  const txs = z.array(EsploraTxSchema).parse(raw)
  return txs.map((tx) => mapEsploraTxToAddressTransaction(tx, address))
}

async function fetchElectrumAddressTxDetails(
  address: string,
  url: string,
  network: Network,
  txids: string[],
  heightByTxid?: Record<string, number>
): Promise<Transaction[]> {
  const client = ElectrumClient.fromUrl(url, network, 'explorer')
  try {
    await client.init()
    const limitedTxids = txids.slice(0, ESPLORA_ADDRESS_TXS_PER_REQUEST)
    if (limitedTxids.length === 0) {
      return []
    }

    // Heights come from the address history the caller already fetched; only
    // fall back to a re-fetch when they were not provided.
    const heights = await resolveElectrumTxHeights(
      client,
      address,
      limitedTxids,
      heightByTxid
    )
    const rawTransactions = await client.getTransactions(limitedTxids)
    const timestamps = await client.getBlockTimestamps(heights)
    return client.parseAddressTransactions(
      address,
      rawTransactions,
      heights,
      timestamps
    )
  } finally {
    client.close()
  }
}

async function resolveElectrumTxHeights(
  client: ElectrumClient,
  address: string,
  txids: string[],
  heightByTxid?: Record<string, number>
): Promise<number[]> {
  if (heightByTxid) {
    return txids.map((txid) => heightByTxid[txid] ?? 0)
  }
  const history = await client.getAddressTransactions(address)
  const fetched = new Map(
    history.map((entry) => [entry.tx_hash, entry.height] as const)
  )
  return txids.map((txid) => fetched.get(txid) ?? 0)
}

export function fetchExplorerAddressTxDetailsFromBackend(
  address: string,
  url: string,
  backend: Backend,
  network: Network,
  txids: string[],
  heightByTxid?: Record<string, number>
): Promise<Transaction[]> {
  if (backend === 'esplora') {
    return fetchEsploraAddressTxDetails(url, address)
  }
  if (backend === 'electrum') {
    return fetchElectrumAddressTxDetails(
      address,
      url,
      network,
      txids,
      heightByTxid
    )
  }
  return Promise.reject(new Error('rpc_unsupported'))
}

export function fetchExplorerAddressTxDetailsFromMempool(
  address: string,
  oracle: Pick<MempoolOracle, 'baseUrl'>
): Promise<Transaction[]> {
  return fetchEsploraAddressTxDetails(oracle.baseUrl, address)
}
