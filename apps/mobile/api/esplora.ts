import { hex } from '@scure/base'
import { z } from 'zod'

import { withNetworkEvent } from '@/api/networkLog/recorder'
import {
  ESPLORA_ERROR_MESSAGES,
  ESPLORA_MIN_CHAIN_TXS_PER_PAGE
} from '@/constants/esplora'
import { BlockSchema, BlockStatusSchema } from '@/types/models/Blockchain'
import {
  EsploraTxOutspendsSchema,
  EsploraTxSchema,
  EsploraUtxoSchema
} from '@/types/models/Esplora'
import type { EsploraTx } from '@/types/models/Esplora'
import type { NetworkContext } from '@/types/models/NetworkLog'
import { throwIfAborted } from '@/utils/abortSignal'
import { getChainApiTag } from '@/utils/networkLog/classify'

const EsploraAddressStatsSchema = z.object({
  chain_stats: z.object({ tx_count: z.number().int().nonnegative() }),
  mempool_stats: z.object({ tx_count: z.number().int().nonnegative() })
})

const BLOCK_HEIGHT_PATTERN = /^\d+$/

const parseBlocks = z.array(BlockSchema).parse
const parseTxs = z.array(EsploraTxSchema).parse
const parseTxIds = z.array(EsploraTxSchema.shape.txid).parse

/** Whether an address history page is full, so older txs may follow it. */
function isFullAddressTxsPage(page: EsploraTx[]) {
  const confirmed = page.filter((tx) => tx.status.confirmed)
  return confirmed.length >= ESPLORA_MIN_CHAIN_TXS_PER_PAGE
}

export default class Esplora {
  public esploraUrl: string
  private readonly context?: NetworkContext
  private readonly signal?: AbortSignal

  constructor(url: string, context?: NetworkContext, signal?: AbortSignal) {
    this.esploraUrl = url
    this.context = context
    this.signal = signal
  }

  async _call(params: string, method: 'GET' | 'POST' = 'GET', body?: string) {
    throwIfAborted(this.signal)
    try {
      const response = await withNetworkEvent(
        getChainApiTag(params, method, this.context),
        () =>
          fetch(this.esploraUrl + params, {
            ...(method !== 'GET' && body !== undefined ? { body } : {}),
            cache: 'no-cache',
            headers: {
              'Content-Type': 'text/plain'
            },
            method,
            signal: this.signal
          })
      )

      if (!response.ok) {
        throw new Error(`HTTP error! Status: ${response.status}`)
      }
      const contentType = response.headers.get('Content-Type') || ''
      if (contentType.includes('application/json')) {
        return await response.json()
      }
      if (contentType.includes('application/octet-stream')) {
        return await response.arrayBuffer()
      }
      return await response.text()
    } catch (error) {
      throw new Error(getVerboseErrorMessage(error), { cause: error })
    }
  }

  async getTxInfo(txid: string) {
    const data = await this._call(`/tx/${txid}`)
    return EsploraTxSchema.parse(data)
  }

  async getTxStatus(txid: string) {
    const data = await this._call(`/tx/${txid}/status`)
    return EsploraTxSchema.shape.status.parse(data)
  }

  async getBlockTxids(hash: string): Promise<string[]> {
    const data = await this._call(`/block/${hash}/txids`)
    return z.array(EsploraTxSchema.shape.txid).parse(data)
  }

  async getTxHex(txid: string) {
    const data = await this._call(`/tx/${txid}/hex`)
    return z.string().parse(data)
  }

  async getTxRaw(txid: string) {
    const data = await this._call(`/tx/${txid}/raw`)
    // TODO: verify is data binary content? unclear for now
    return data
  }

  async broadcastTransaction(txHex: string): Promise<string> {
    const data = await this._call('/tx', 'POST', txHex)
    return z.string().parse(data)
  }

  async getTxInputValues(txid: string) {
    const txInfo = await this.getTxInfo(txid)
    return txInfo.vin.map((input) => ({
      previousOutput: {
        txid: input.txid,
        vout: input.vout
      },
      scriptSig: [...hex.decode(input.scriptsig ?? '')],
      sequence: input.sequence,
      value: input.prevout?.value,
      witness: input.witness?.map((w) => [...hex.decode(w)])
    }))
  }

  async getTxOutspends(txid: string) {
    const data = await this._call(`/tx/${txid}/outspends`)
    return EsploraTxOutspendsSchema.parse(data)
  }

  async getBlockInfo(blockHash: string) {
    const data = await this._call(`/block/${blockHash}`)
    return BlockSchema.parse(data)
  }

  async getBlockRawHex(blockHash: string): Promise<string> {
    const data = await this._call(`/block/${blockHash}/raw`)
    if (typeof data === 'string') {
      const trimmed = data.trim()
      if (/^[0-9a-f]+$/i.test(trimmed)) {
        return trimmed.toLowerCase()
      }
      return Buffer.from(trimmed, 'binary').toString('hex')
    }
    if (data instanceof ArrayBuffer) {
      return Buffer.from(data).toString('hex')
    }
    throw new Error('Unexpected block raw response')
  }

  async getBlockStatus(blockHash: string) {
    const data = await this._call(`/block/${blockHash}/status`)
    return BlockStatusSchema.parse(data)
  }

  async getBlockTransactions(blockHash: string, startIndex = 0) {
    const data = await this._call(`/block/${blockHash}/txs/${startIndex}`)
    return parseTxs(data)
  }

  async getBlockTransactionIds(blockHash: string) {
    const data = await this._call(`/block/${blockHash}/txids`)
    return parseTxIds(data)
  }

  async getBlockAtHeight(height: number) {
    const data = await this._call(`/block-height/${height}`)
    return BlockSchema.shape.id.parse(data)
  }

  async getLatestBlockHash() {
    const data = await this._call('/blocks/tip/hash')
    return BlockSchema.shape.id.parse(data)
  }

  async getLatestBlockHeight() {
    const data = await this._call('/blocks/tip/height')
    // A web page answers too, but not with a height.
    if (!BLOCK_HEIGHT_PATTERN.test(String(data).trim())) {
      throw new Error('The server did not return a block height')
    }
    return Number(data)
  }

  async getBlocks(startHeight: number) {
    const data = await this._call(`/blocks/${startHeight}`)
    return parseBlocks(data)
  }

  async getAddressTxs(address: string, stopAtTxids?: Set<string>) {
    const endpoint = `/address/${address}/txs`
    const data = await this._call(endpoint)
    const transactions = parseTxs(data)

    let lastRequestTransactions = transactions
    while (isFullAddressTxsPage(lastRequestTransactions)) {
      // Early stop: if every txid on this page is already known, no need to paginate further
      if (
        stopAtTxids &&
        lastRequestTransactions.every((tx) => stopAtTxids.has(tx.txid))
      ) {
        break
      }

      const lastTransaction = transactions.at(-1)
      if (!lastTransaction) {
        break
      }
      const data = await this._call(
        `/address/${address}/txs?after_txid=${lastTransaction.txid}`
      )
      const nextPageTransactions = parseTxs(data)
      lastRequestTransactions = nextPageTransactions
      transactions.push(...nextPageTransactions)
    }

    return transactions
  }

  async getAddressTxsInMempool(address: string) {
    const data = await this._call(`/address/${address}/txs/mempool`)
    return parseTxs(data)
  }

  /** Address summary (chain/mempool funded/spent sums). */
  getAddress(address: string): Promise<unknown> {
    return this._call(`/address/${address}`)
  }

  /** How many confirmed and mempool transactions the address has. */
  async getAddressTxCounts(address: string) {
    const data = EsploraAddressStatsSchema.parse(await this.getAddress(address))
    return {
      confirmed: data.chain_stats.tx_count,
      mempool: data.mempool_stats.tx_count
    }
  }

  /** First page of address txs only (no pagination). */
  getAddressTxsPage(address: string): Promise<unknown> {
    return this._call(`/address/${address}/txs`)
  }

  async getAddressUtxos(address: string) {
    const data = await this._call(`/address/${address}/utxo`)
    return z.array(EsploraUtxoSchema).parse(data)
  }

  async getMempoolInfo() {
    return await this._call('/mempool')
  }

  async getMempoolTxIds() {
    return await this._call('/mempool/txids')
  }

  async getRecentMempool() {
    return await this._call('/mempool/recent')
  }

  async getFeeEstimates() {
    return await this._call('/fee-estimates')
  }

  static async test(url: string, timeout: number) {
    const esploraClient = new Esplora(url)
    const fetchPromise = esploraClient.getLatestBlockHeight()
    const timeoutPromise = new Promise((_resolve, reject) => {
      setTimeout(() => {
        reject(new Error('timeout'))
      }, timeout)
    })

    try {
      await Promise.race([fetchPromise, timeoutPromise])
      return true
    } catch (error) {
      throw new Error(getVerboseErrorMessage(error), { cause: error })
    }
  }
}

function getVerboseErrorMessage(error: unknown) {
  if (!(error instanceof Error)) {
    return 'Unkown error'
  }
  for (const errorType of ESPLORA_ERROR_MESSAGES) {
    if (error.message.includes(errorType.error)) {
      return errorType.reason
    }
  }
  return error.message
}
