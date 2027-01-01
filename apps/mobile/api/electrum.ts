import { hex } from '@scure/base'
import * as bitcoinjs from 'bitcoinjs-lib'
import BlueWalletElectrumClient from 'electrum-client'
import TcpSocket from 'react-native-tcp-socket'
import { z } from 'zod'

import { toUtxoRequestError } from '@/api/electrumRefusal'
import {
  settleNetworkEntry,
  startNetworkEntry
} from '@/api/networkLog/recorder'
import {
  ELECTRUM_CONNECT_TIMEOUT_MS,
  ELECTRUM_CONNECT_TOR_TIMEOUT_MS,
  ELECTRUM_CONNECTION_CHECK_INTERVAL,
  ELECTRUM_CONNECTION_TIMEOUT,
  ELECTRUM_TX_CACHE_MAX_ENTRIES
} from '@/constants/electrum'
import { NETWORK_RESULT_CLOSED } from '@/constants/networkLog'
import { MS_PER_SECOND } from '@/constants/time'
import { ElectrumClientSchema } from '@/types/models/Electrum'
import type { ElectrumClientInterface } from '@/types/models/Electrum'
import type {
  FinishNetworkEntry,
  NetworkContext,
  NetworkResult,
  NetworkTag
} from '@/types/models/NetworkLog'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import type { Network } from '@/types/settings/blockchain'
import { bitcoinjsNetwork } from '@/utils/bitcoin'
import { bytesEqual } from '@/utils/byteArray'
import { getErrorMessage } from '@/utils/error'
import { getElectrumTag } from '@/utils/networkLog/classify'
import { isRecord } from '@/utils/object'
import { isOnionUrl } from '@/utils/serverPrivacy'
import { destroyOnceSettled } from '@/utils/socketLifecycle'
import { time } from '@/utils/time'
import { TxDecoded } from '@/utils/txDecoded'
import { isValidDomainName, isValidIPAddress, isValidPort } from '@/utils/url'

type TcpSocketInstance = InstanceType<typeof TcpSocket.Socket>

// TLSSocketOptions omits rejectUnauthorized from its types, but both native
// implementations (Android/iOS) honor it.
type VerifyingTLSSocketOptions = ConstructorParameters<
  typeof TcpSocket.TLSSocket
>[1] & { rejectUnauthorized: boolean }

// The library hardcodes `{ rejectUnauthorized: false }` when wrapping the
// TCP socket with TLS (client.js `initSocket`), silently disabling
// certificate verification on every ssl:// Electrum connection and exposing
// all wallet traffic to trivial MITM. Force verification on: with no custom
// CA configured, react-native-tcp-socket then uses the system trust store
// on Android and kCFStreamSSLPeerName + system trust evaluation on iOS.
class VerifyingTLSSocket extends TcpSocket.TLSSocket {
  constructor(socket: TcpSocketInstance) {
    const options: VerifyingTLSSocketOptions = { rejectUnauthorized: true }
    super(socket, options)
  }

  destroy() {
    destroyOnceSettled(this, () => super.destroy())
    return this
  }
}

class SettledDestroySocket extends TcpSocket.Socket {
  destroy() {
    destroyOnceSettled(this, () => super.destroy())
    return this
  }
}

/**
 * Validates the untrusted `server.version` response:
 * [server software version, protocol version].
 */
export const ElectrumServerVersionSchema = z.tuple([z.string(), z.string()])

const ElectrumBatchResponseSchema = z.array(
  z.object({
    error: z.unknown().optional(),
    param: z.string(),
    result: z.unknown().optional()
  })
)

// `blockchain.scripthash.subscribe`: the status hash, or null for an unused
// address.
const ElectrumStatusHashSchema = z.string().nullable()

const ElectrumVerboseTxSchema = z.object({
  blockhash: z.string().optional(),
  blocktime: z.number().optional(),
  confirmations: z.number().int().nonnegative().optional(),
  height: z.number().int().optional(),
  hex: z.string(),
  time: z.number().optional()
})

export type ElectrumVerboseTransaction = {
  blockHash?: string
  blockHeight?: number
  blockTime?: number
  confirmations?: number
  confirmed: boolean
  hex: string
}

function scriptBytesToScriptHash(script: Uint8Array): string {
  const hash = bitcoinjs.crypto.sha256(script)
  // eslint-disable-next-line unicorn/no-array-reverse -- Hermes lacks TypedArray#toReversed
  return Buffer.from(hash).reverse().toString('hex')
}

type ScriptHashBatchRequest<T> = {
  addresses: readonly string[]
  missingMessage: string
  request: (scriptHashes: string[]) => Promise<unknown>
  resultSchema: z.ZodType<T>
}

/** A batch resolves even when the server rejects some of its items. */
function getBatchResult(responses: unknown): NetworkResult {
  const failed = Array.isArray(responses)
    ? responses.find((response) => isRecord(response) && response.error)
    : undefined
  return failed
    ? { error: getErrorMessage(failed.error), ok: false }
    : { ok: true }
}

// The native socket reports a failure as text, not as an Error.
function toConnectError(failure: unknown, host: string, port: number) {
  if (failure instanceof Error) {
    return failure
  }
  const reason = typeof failure === 'string' && failure ? ` (${failure})` : ''
  return new Error(`Electrum server ${host}:${port} is unreachable${reason}`)
}

class ModifiedClient extends BlueWalletElectrumClient {
  context?: NetworkContext
  private readonly openEntries = new Set<FinishNetworkEntry>()

  private record<T>(
    tag: NetworkTag,
    operation: () => Promise<T>,
    getResult?: (value: T) => NetworkResult
  ) {
    const finish = startNetworkEntry({
      ...tag,
      url: `${this._protocol}://${this.host}:${this.port}`
    })
    this.openEntries.add(finish)
    return settleNetworkEntry(finish, operation, getResult).finally(() =>
      this.openEntries.delete(finish)
    )
  }

  // The library never settles requests that are open when it closes.
  override close() {
    super.close()
    for (const finish of this.openEntries) {
      finish(NETWORK_RESULT_CLOSED)
    }
    this.openEntries.clear()
  }

  override request(method: string, params: unknown[]) {
    return this.record(getElectrumTag(method, this.context), () =>
      super.request(method, params)
    )
  }

  override requestBatch(
    method: string,
    params: string[],
    secondParam?: unknown
  ) {
    return this.record(
      getElectrumTag(method, this.context),
      () => super.requestBatch(method, params, secondParam),
      getBatchResult
    )
  }

  // Same as the library's connectSocket, plus a connect timeout.
  override connectSocket(conn: TcpSocketInstance, port: number, host: string) {
    const connectTimeout = isOnionUrl(host)
      ? ELECTRUM_CONNECT_TOR_TIMEOUT_MS
      : ELECTRUM_CONNECT_TIMEOUT_MS
    const connect = () =>
      new Promise<void>((resolve, reject) => {
        function handleError(failure: unknown) {
          reject(toConnectError(failure, host, port))
        }
        conn.connect({ connectTimeout, host, port: Number(port) }, () => {
          conn.removeListener('error', handleError)
          resolve()
        })
        conn.on('error', handleError)
      })
    return this.record(
      {
        context: this.context,
        event: 'bitcoinServerConnect',
        timeoutMs: connectTimeout
      },
      connect
    )
  }

  keepAlive() {
    if (this.timeout !== null && this.timeout !== undefined) {
      clearTimeout(this.timeout)
    }
    const now = time.now()
    this.timeout = setTimeout(async () => {
      if (
        this.timeLastCall !== 0 &&
        now > this.timeLastCall + ELECTRUM_CONNECTION_CHECK_INTERVAL
      ) {
        const pingTimer = setTimeout(() => {
          this.onError(new Error('keepalive ping timeout'))
        }, ELECTRUM_CONNECTION_TIMEOUT)

        try {
          await this.server_ping()
        } finally {
          clearTimeout(pingTimer)
        }
      }
    }, ELECTRUM_CONNECTION_CHECK_INTERVAL)
  }
}

// Electrum servers are not trusted: a malicious server (or a MITM, if TLS
// verification ever fails) could serve fabricated transactions and inflated
// UTXO values — e.g. reporting a 0.01 BTC UTXO as 1 BTC so the signed segwit
// transaction pays the difference as miner fee. Every raw transaction is
// verified against the txid it was requested with, and every reported UTXO
// is cross-checked against its (verified) creating transaction.
function assertRawTxMatchesTxid(rawTxHex: string, expectedTxid: string): void {
  let actualTxid: string
  try {
    actualTxid = bitcoinjs.Transaction.fromHex(rawTxHex).getId()
  } catch {
    throw new Error('Electrum server returned malformed transaction data')
  }
  if (actualTxid.toLowerCase() !== expectedTxid.toLowerCase()) {
    throw new Error(
      'Electrum server returned a transaction that does not match the requested txid'
    )
  }
}

/** Converts an input's outpoint hash (wire byte order) into its txid. */
function outpointHashToTxid(hash: Uint8Array): string {
  // eslint-disable-next-line unicorn/no-array-reverse -- Hermes lacks TypedArray#toReversed
  return Buffer.from(hash).reverse().toString('hex')
}

class BaseElectrumClient {
  client: ModifiedClient
  network: bitcoinjs.networks.Network
  private txCache = new Map<string, string>()

  constructor(
    {
      host,
      port,
      protocol = 'ssl',
      network = 'signet'
    }: ElectrumClientInterface['props'],
    context?: NetworkContext
  ) {
    const net = { Socket: SettledDestroySocket }
    const tls = { TLSSocket: VerifyingTLSSocket }
    const options = {}
    this.client = new ModifiedClient(net, tls, port, host, protocol, options)
    this.client.context = context
    this.network = bitcoinjsNetwork(network)
  }

  static fromUrl(
    url: string,
    network: Network,
    context?: NetworkContext
  ): ElectrumClient {
    const port = url.replace(/.*:/, '')
    const protocol = url.replace(/:\/\/.*/, '')
    const host = url.replace(`${protocol}://`, '').replace(`:${port}`, '')

    const isValidDomain = isValidDomainName(host)
    const isValidIP = isValidIPAddress(host)
    const isValidProtocol = ['ssl', 'tls', 'tcp'].includes(protocol)
    if (
      !(isValidDomain || isValidIP) ||
      !isValidPort(port) ||
      !isValidProtocol
    ) {
      throw new Error(`Backend URL ${url} seems invalid.`)
    }

    const props = ElectrumClientSchema.shape.props.parse({
      host,
      network,
      port: Number(port),
      protocol
    })

    return new ElectrumClient(props, context)
  }

  static async initClientFromUrl(
    url: string,
    network: Network = 'bitcoin',
    context?: NetworkContext
  ): Promise<ElectrumClient> {
    const client = ElectrumClient.fromUrl(url, network, context)
    await client.init()
    return client
  }

  static async test(url: string, network: Network, timeout: number) {
    let client: ElectrumClient | null = null
    let timeoutId: NodeJS.Timeout | null = null

    try {
      client = ElectrumClient.fromUrl(url, network)

      // The library sets socket.setTimeout(5000) which fires silently after 5s
      // of inactivity. On physical devices over WiFi the TLS handshake can
      // take longer, so we disable the library's timer entirely and rely on
      // our outer JS timeout instead.
      const { conn } = client.client
      if (conn && typeof conn.setTimeout === 'function') {
        conn.setTimeout(0)
      }

      const pingPromise = client.client.initElectrum(
        { client: 'satsigner', version: '1.4' },
        { callback: null, maxRetry: 0 }
      )

      const timeoutPromise = new Promise((_resolve, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error(`timeout after ${timeout}ms`))
        }, timeout)
      })

      await Promise.race([pingPromise, timeoutPromise])

      if (timeoutId) {
        clearTimeout(timeoutId)
        timeoutId = null
      }

      return true
    } catch {
      if (timeoutId) {
        clearTimeout(timeoutId)
      }
      return false
    } finally {
      try {
        client?.close()
      } catch {
        /* silently ignored */
      }
    }
  }

  async init() {
    // maxRetry: 0 disables the library's built-in reconnect loop.
    // The library's reconnect() resets maxRetry to 1000 on every call,
    // creating an unbounded loop that leaks a new OS thread per attempt
    // and causes pthread_create OOM on Android.
    //
    // Disable the library's 5s socket inactivity timer — on physical devices
    // over WiFi the TLS handshake can exceed 5s, and letting the timer fire
    // silently (or worse, destroying the socket) causes spurious failures.
    const { conn } = this.client
    if (conn && typeof conn.setTimeout === 'function') {
      conn.setTimeout(0)
    }
    await this.client.initElectrum(
      { client: 'satsigner', version: '1.4' },
      { callback: null, maxRetry: 0 }
    )
  }

  close() {
    this.client.close()
  }

  reconnect() {
    this.client.reconnect()
  }

  addressToScriptHash(address: string) {
    const { network } = this
    const script = bitcoinjs.address.toOutputScript(address, network)
    return scriptBytesToScriptHash(script)
  }

  async getAddressBalance(address: string) {
    const scriptHash = this.addressToScriptHash(address)
    const data = await this.client.blockchainScripthash_getBalance(scriptHash)
    return ElectrumClientSchema.shape.addressBalance.parse(data)
  }

  async getAddressUtxos(address: string) {
    const scriptHash = this.addressToScriptHash(address)
    const data = await this.requestUtxos(scriptHash)
    const utxos = ElectrumClientSchema.shape.addressUtxos.parse(data)
    await this.verifyAddressUtxos(address, utxos)
    return utxos
  }

  private async requestUtxos(scriptHash: string): Promise<unknown> {
    try {
      return await this.client.blockchainScripthash_listunspent(scriptHash)
    } catch (error) {
      throw toUtxoRequestError(error, this.client.host)
    }
  }

  // Cross-check every server-reported UTXO against its creating transaction
  // (itself verified by txid): the output must exist, pay the expected
  // address, and carry the exact value the server claimed.
  private async verifyAddressUtxos(
    address: string,
    utxos: ElectrumClientInterface['addressUtxos']
  ): Promise<void> {
    if (utxos.length === 0) {
      return
    }
    const expectedScript = bitcoinjs.address.toOutputScript(
      address,
      this.network
    )
    const txids = [...new Set(utxos.map((utxo) => utxo.tx_hash))]
    const rawTxs = await this.getTransactions(txids)
    const prevTxById = new Map(
      txids.map((txid, index) => [
        txid.toLowerCase(),
        bitcoinjs.Transaction.fromHex(rawTxs[index])
      ])
    )
    for (const utxo of utxos) {
      const prevTx = prevTxById.get(utxo.tx_hash.toLowerCase())
      const out = prevTx?.outs[utxo.tx_pos]
      if (
        !out ||
        Number(out.value) !== utxo.value ||
        !bytesEqual(out.script, expectedScript)
      ) {
        throw new Error(
          'Electrum server returned UTXO data inconsistent with the blockchain'
        )
      }
    }
  }

  async getAddressTransactions(address: string) {
    const scriptHash = this.addressToScriptHash(address)
    const data = await this.client.blockchainScripthash_getHistory(scriptHash)
    return ElectrumClientSchema.shape.addressTxs.parse(data)
  }

  /**
   * The histories of many addresses in one batch request, in the order
   * given. A missing or malformed answer for any address rejects.
   */
  getAddressHistories(addresses: readonly string[]) {
    return this.requestScriptHashBatch({
      addresses,
      missingMessage: 'Electrum server did not return an address history',
      request: (scriptHashes) =>
        this.client.blockchainScripthash_getHistoryBatch(scriptHashes),
      resultSchema: ElectrumClientSchema.shape.addressTxs
    })
  }

  /**
   * Subscribe to many addresses in one batch request and return each address's
   * 32-byte Electrum status hash (or null if unused), in the order given.
   * Comparing status hashes lets quick checks skip downloading full histories
   * for addresses whose history has not changed (same mechanism as Sparrow).
   */
  getAddressStatusHashes(addresses: readonly string[]) {
    return this.requestScriptHashBatch({
      addresses,
      missingMessage: 'Electrum server did not return an address status hash',
      request: (scriptHashes) =>
        this.client.requestBatch(
          'blockchain.scripthash.subscribe',
          scriptHashes
        ),
      resultSchema: ElectrumStatusHashSchema
    })
  }

  /**
   * One batch request for many addresses, each answer returned in the order
   * given whatever order the server replies in. A missing or malformed answer
   * for any address rejects.
   */
  private async requestScriptHashBatch<T>({
    addresses,
    missingMessage,
    request,
    resultSchema
  }: ScriptHashBatchRequest<T>) {
    if (addresses.length === 0) {
      return []
    }
    const scriptHashes = addresses.map((address) =>
      this.addressToScriptHash(address)
    )
    const responses = ElectrumBatchResponseSchema.parse(
      await request(scriptHashes)
    )
    const responseByScriptHash = new Map(
      responses.map((response) => [response.param, response])
    )
    return scriptHashes.map((scriptHash) => {
      const response = responseByScriptHash.get(scriptHash)
      if (!response || response.error !== undefined) {
        throw new Error(missingMessage)
      }
      return resultSchema.parse(response.result)
    })
  }

  async getAddressUnconfirmed(address: string) {
    const scriptHash = this.addressToScriptHash(address)
    const data = await this.client.blockchainScripthash_getMempool(scriptHash)
    return ElectrumClientSchema.shape.addressUnconfirmed.parse(data)
  }

  async getScriptHashHistory(scriptHex: string) {
    const scriptHash = scriptBytesToScriptHash(hex.decode(scriptHex))
    const data = await this.client.blockchainScripthash_getHistory(scriptHash)
    return ElectrumClientSchema.shape.addressTxs.parse(data)
  }

  async getTransactionRaw(txid: string, verbose = false) {
    const cached = this.txCache.get(txid.toLowerCase())
    if (cached !== undefined && !verbose) {
      return cached
    }
    const txRaw = await this.client.blockchainTransaction_get(txid, verbose)

    // this does NOT parse the raw transaction! it only validates it is a string
    const raw = z.string().parse(txRaw)
    if (!verbose) {
      assertRawTxMatchesTxid(raw, txid)
      this.cacheTransaction(txid, raw)
    }
    return raw
  }

  async getTransactionVerbose(
    txid: string
  ): Promise<ElectrumVerboseTransaction> {
    const response = await this.client.blockchainTransaction_get(txid, true)
    const parsed = ElectrumVerboseTxSchema.parse(response)
    assertRawTxMatchesTxid(parsed.hex, txid)
    this.cacheTransaction(txid, parsed.hex)

    const confirmed =
      (parsed.confirmations !== undefined && parsed.confirmations > 0) ||
      Boolean(parsed.blockhash)
    const confirmations = confirmed ? parsed.confirmations : 0
    const blockHeight =
      confirmed && parsed.height !== undefined && parsed.height > 0
        ? parsed.height
        : undefined

    return {
      blockHash: confirmed ? parsed.blockhash : undefined,
      blockHeight,
      blockTime: confirmed ? (parsed.blocktime ?? parsed.time) : undefined,
      confirmations,
      confirmed,
      hex: parsed.hex
    }
  }

  async getTransactions(txIds: string[]) {
    const verbose = false // verbose=true is not supported by some clients
    const rawTxs: string[] = []
    for (const txid of txIds) {
      const cached = this.txCache.get(txid.toLowerCase())
      if (cached !== undefined) {
        rawTxs.push(cached)
        continue
      }
      const raw = await this.client.blockchainTransaction_get(txid, verbose)
      const parsedRaw = z.string().parse(raw)
      assertRawTxMatchesTxid(parsedRaw, txid)
      this.cacheTransaction(txid, parsedRaw)
      rawTxs.push(parsedRaw)
    }
    return rawTxs
  }

  private cacheTransaction(txid: string, rawTxHex: string): void {
    if (this.txCache.size >= ELECTRUM_TX_CACHE_MAX_ENTRIES) {
      this.txCache.clear()
    }
    this.txCache.set(txid.toLowerCase(), rawTxHex)
  }
}

class ElectrumClient extends BaseElectrumClient {
  async getBlock(height: number) {
    const data = await this.client.blockchainBlock_header(height)
    const blockHeaderRaw = z.string().parse(data)
    const blockHeader = bitcoinjs.Block.fromHex(blockHeaderRaw)
    return blockHeader
  }

  subscribeToBlockHeaders() {
    return this.client.blockchainHeaders_subscribe()
  }

  getMempoolFeeHistogram() {
    return this.client.mempool_getFeeHistogram()
  }

  async getServerVersion(): Promise<[string, string]> {
    const result = await this.client.server_version('satsigner', '1.4')
    const version = ElectrumServerVersionSchema.safeParse(result)
    return version.success ? version.data : ['', '']
  }

  async getServerBanner(): Promise<string> {
    const result = await this.client.server_banner()
    return typeof result === 'string' ? result : ''
  }

  async getBlockTimestamp(height: number): Promise<number> {
    const data = await this.client.blockchainBlock_header(height)
    const blockHeaderRaw = z.string().parse(data)
    const blockHeader = bitcoinjs.Block.fromHex(blockHeaderRaw)
    return blockHeader.timestamp
  }

  async getBlockTimestamps(heights: number[]): Promise<(number | undefined)[]> {
    const heightTimestampDict: Record<number, number> = {}
    const timestamps: (number | undefined)[] = []
    for (const height of heights) {
      // Electrum uses 0 for unconfirmed and -1 for txs with unconfirmed parents.
      // Skip those — genesis (height 0) is never a real confirmation height here.
      if (height <= 0) {
        timestamps.push(undefined)
        continue
      }
      if (heightTimestampDict[height] === undefined) {
        heightTimestampDict[height] = await this.getBlockTimestamp(height)
      }
      timestamps.push(heightTimestampDict[height])
    }
    return timestamps
  }

  // Refactor to use only the TXID instead of the transaction?
  async getTxInputValues(tx: Transaction): Promise<Transaction['vin']> {
    const vin: Transaction['vin'] = []
    const txIds = tx.vin.map((input) => input.previousOutput.txid)
    const vouts = tx.vin.map((input) => input.previousOutput.vout)
    const previousTxsRaw = await this.getTransactions(txIds)
    for (let i = 0; i < tx.vin.length; i += 1) {
      const vout = vouts[i]
      const prevTx = bitcoinjs.Transaction.fromHex(previousTxsRaw[i])
      const { value } = prevTx.outs[vout]
      vin.push({
        ...tx.vin[i],
        value: Number(value)
      })
    }
    return vin
  }

  parseAddressUtxos(
    address: string,
    utxos: ElectrumClientInterface['addressUtxos'],
    timestamps: (number | undefined)[],
    addressKeychain: Utxo['keychain']
  ) {
    const parsedUtxos: Utxo[] = utxos.map((electrumUtxo, index) => ({
      addressTo: address,
      keychain: addressKeychain,
      label: '',
      script: [...bitcoinjs.address.toOutputScript(address, this.network)],
      timestamp:
        timestamps[index] !== undefined
          ? new Date(timestamps[index] * MS_PER_SECOND)
          : undefined,
      txid: electrumUtxo.tx_hash,
      value: electrumUtxo.value,
      vout: electrumUtxo.tx_pos
    }))

    return parsedUtxos
  }

  parseAddressTransactions(
    address: string,
    rawTransactions: string[],
    heights: number[],
    timestamps: (number | undefined)[]
  ): Transaction[] {
    const transactions: Transaction[] = []
    const { network } = this

    // this is used to look up the parent transaction of an input
    const parsedTransactions: TxDecoded[] = []
    const txDictionary: Record<string, number> = {}

    for (const [index, rawTx] of rawTransactions.entries()) {
      const parsedTx = TxDecoded.fromHex(rawTx)
      const timestampSeconds = timestamps[index]
      const tx: Transaction = {
        address,
        blockHeight: heights[index],
        id: parsedTx.getId(),
        label: '',
        lockTime: parsedTx.locktime,
        lockTimeEnabled: parsedTx.locktime > 0,
        prices: {},
        raw: [...hex.decode(rawTx)],
        received: 0,
        sent: 0,
        size: parsedTx.byteLength(),
        timestamp:
          timestampSeconds !== undefined
            ? new Date(timestampSeconds * MS_PER_SECOND)
            : undefined,
        type: 'send',
        version: parsedTx.version,
        vin: [],
        vout: [],
        vsize: parsedTx.virtualSize(),
        weight: parsedTx.weight()
      }

      transactions.push(tx)
      parsedTransactions.push(parsedTx)
      txDictionary[tx.id] = index
    }

    // Compute sent and received vales
    // Also, add the fields VINS && VOUTS to the transaction
    for (let i = 0; i < transactions.length; i += 1) {
      const currentTx = parsedTransactions[i]
      const outputCount = Number(currentTx.getOutputCount().value)
      const inputCount = Number(currentTx.getInputCount().value)

      for (let j = 0; j < outputCount; j += 1) {
        const addr = currentTx.generateOutputScriptAddress(j, network)
        const value = Number(currentTx.getOutputValue(j).value)
        const script = [...currentTx.outs[j].script]

        transactions[i].vout.push({ address: addr, script, value })

        if (addr !== address) {
          continue
        }
        transactions[i].received += value
      }

      for (let j = 0; j < inputCount; j += 1) {
        const prevTxId = outpointHashToTxid(currentTx.ins[j].hash)
        const vout = Number(currentTx.getInputIndex(j).value)
        const { sequence } = currentTx.ins[j]
        const witness = currentTx.ins[j].witness.map((w) => [...w])
        const scriptSig = [...currentTx.ins[j].script]

        transactions[i].vin?.push({
          previousOutput: {
            txid: prevTxId,
            vout
          },
          scriptSig,
          sequence,
          witness
        })

        if (txDictionary[prevTxId] === undefined) {
          continue
        }
        const prevTxIndex = txDictionary[prevTxId]
        const parentTx = parsedTransactions[prevTxIndex]
        const addr = parentTx.generateOutputScriptAddress(vout, network)

        if (addr !== address) {
          continue
        }
        const value = Number(parentTx.getOutputValue(vout).value)
        transactions[i].sent += value
      }

      transactions[i].type =
        transactions[i].received > transactions[i].sent ? 'receive' : 'send'
    }

    return transactions
  }

  parseAddressPartialTransactions(
    address: string,
    partialTransactions: Transaction[]
  ) {
    const transactions = [...partialTransactions]
    const txidToParsedTxIndex: Record<string, number> = {}
    const parsedTransactions: TxDecoded[] = []

    for (const tx of transactions) {
      const { id, raw } = tx
      if (!raw) {
        continue
      }
      const txHex = hex.encode(Uint8Array.from(raw))
      txidToParsedTxIndex[id] = parsedTransactions.length
      parsedTransactions.push(TxDecoded.fromHex(txHex))
    }

    // Compute sent and received vales
    // Also, add the fields VINS && VOUTS to the transaction
    for (let i = 0; i < transactions.length; i += 1) {
      if (transactions[i].raw === undefined) {
        continue
      }

      const txid = transactions[i].id
      const index = txidToParsedTxIndex[txid]
      const currentTx = parsedTransactions[index]
      const outputCount = Number(currentTx.getOutputCount().value)
      const inputCount = Number(currentTx.getInputCount().value)

      transactions[i] = {
        ...transactions[i],
        received: 0,
        sent: 0,
        vin: [],
        vout: []
      }

      for (let j = 0; j < outputCount; j += 1) {
        const addr = currentTx.generateOutputScriptAddress(j, this.network)
        const value = Number(currentTx.getOutputValue(j).value)
        const script = [...currentTx.outs[j].script]

        transactions[i].vout.push({ address: addr, script, value })

        if (addr !== address) {
          continue
        }
        transactions[i].received += value
      }

      for (let j = 0; j < inputCount; j += 1) {
        const prevTxId = outpointHashToTxid(currentTx.ins[j].hash)
        const vout = Number(currentTx.getInputIndex(j).value)
        const { sequence } = currentTx.ins[j]
        const witness = currentTx.ins[j].witness.map((w) => [...w])
        const scriptSig = [...currentTx.ins[j].script]

        transactions[i].vin?.push({
          previousOutput: {
            txid: prevTxId,
            vout
          },
          scriptSig,
          sequence,
          witness
        })

        if (txidToParsedTxIndex[prevTxId] === undefined) {
          continue
        }
        const prevTxIndex = txidToParsedTxIndex[prevTxId]
        const parentTx = parsedTransactions[prevTxIndex]
        const addr = parentTx.generateOutputScriptAddress(vout, this.network)

        if (addr !== address) {
          continue
        }
        const value = Number(parentTx.getOutputValue(vout).value)
        transactions[i].sent += value
      }

      transactions[i].type =
        transactions[i].received > transactions[i].sent ? 'receive' : 'send'
    }

    return transactions
  }

  broadcastTransactionHex(rawTxHex: string) {
    return this.client.blockchainTransaction_broadcast(rawTxHex)
  }
}

export function closeElectrumClientQuietly(
  client: ElectrumClient | null | undefined
): void {
  try {
    client?.close()
  } catch {
    /* silently ignored */
  }
}

export default ElectrumClient
