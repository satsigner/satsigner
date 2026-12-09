import ElectrumClient from '@/api/electrum'
import { assertElectrumReachable } from '@/api/electrumReachability'
import Esplora from '@/api/esplora'
import {
  QUICK_CHECK_ELECTRUM_BATCH_SIZE,
  QUICK_CHECK_ESPLORA_PARALLEL_REQUESTS
} from '@/constants/sync'
import type { StatusHashMap } from '@/storage/electrumStatusCache'
import type { Server } from '@/types/settings/blockchain'
import { chunk } from '@/utils/array'
import type { AddressActivity } from '@/utils/quickCheck'

type ReadOptions = {
  /**
   * Optional cached Electrum status hashes (`address -> statusHash | null`).
   * When provided on Electrum, `readAddressActivity` checks
   * `blockchain.scripthash.subscribe` first and skips `get_history` for any
   * address whose status hash still matches the cache.
   */
  cachedStatusHashes?: StatusHashMap
  onProgress?: (done: number, total: number) => void
  /** Called with freshly observed Electrum status hashes for caching. */
  onStatusHashes?: (hashes: StatusHashMap) => void
  signal?: AbortSignal
}

const CANCELLED_MESSAGE = 'Address activity read cancelled'

function throwIfAborted(signal: AbortSignal | undefined) {
  if (signal?.aborted) {
    throw new Error(CANCELLED_MESSAGE)
  }
}

/**
 * Settles with `request`, or rejects as soon as `signal` aborts. Aborting
 * calls `onAbort` (closing the socket) so the request itself settles too.
 */
async function raceAbort<T>(
  request: Promise<T>,
  signal: AbortSignal | undefined,
  onAbort?: () => void
): Promise<T> {
  if (!signal) {
    return request
  }
  const listener: { handle?: () => void } = {}
  const aborted = new Promise<never>((_resolve, reject) => {
    // Reject first: onAbort can reject `request` synchronously, and the
    // race must report the cancellation, not the closed socket.
    listener.handle = () => {
      reject(new Error(CANCELLED_MESSAGE))
      onAbort?.()
    }
    if (signal.aborted) {
      listener.handle()
      return
    }
    signal.addEventListener('abort', listener.handle, { once: true })
  })
  try {
    return await Promise.race([request, aborted])
  } finally {
    if (listener.handle) {
      signal.removeEventListener('abort', listener.handle)
    }
  }
}

async function openElectrumClient(
  server: Server,
  signal: AbortSignal | undefined
): Promise<ElectrumClient> {
  await assertElectrumReachable(server.url)
  throwIfAborted(signal)
  return ElectrumClient.initClientFromUrl(server.url, server.network)
}

async function closeWhenConnected(connecting: Promise<ElectrumClient>) {
  try {
    const client = await connecting
    client.close()
  } catch {
    // Never connected: no socket to close.
  }
}

function connectElectrum(
  server: Server,
  signal: AbortSignal | undefined
): Promise<ElectrumClient> {
  const connecting = openElectrumClient(server, signal)
  return raceAbort(connecting, signal, () => closeWhenConnected(connecting))
}

async function readHistoryActivity(
  client: ElectrumClient,
  addresses: readonly string[],
  signal: AbortSignal | undefined
): Promise<AddressActivity[]> {
  if (addresses.length === 0) {
    return []
  }
  throwIfAborted(signal)
  const histories = await raceAbort(
    client.getAddressHistories(addresses),
    signal,
    () => client.close()
  )
  return histories.map((history, index) => ({
    address: addresses[index],
    confirmedCount: history.filter((entry) => entry.height > 0).length,
    unconfirmedTxids: history
      .filter((entry) => entry.height <= 0)
      .map((entry) => entry.tx_hash)
  }))
}

/** Null when the server rejects the batch subscribe: read histories instead. */
async function readStatusHashes(
  client: ElectrumClient,
  addresses: readonly string[],
  signal: AbortSignal | undefined
) {
  try {
    return await raceAbort(
      client.getAddressStatusHashes(addresses),
      signal,
      () => client.close()
    )
  } catch (error) {
    if (signal?.aborted) {
      throw error
    }
    return null
  }
}

/**
 * Which addresses need their history read: an unchanged status hash means an
 * unchanged history, and a null one means no history at all.
 */
function compareStatusHashes(
  addresses: readonly string[],
  statusHashes: readonly (string | null)[],
  cachedStatusHashes: StatusHashMap
) {
  const entries = addresses.map((address, index) => ({
    address,
    isCached:
      Object.hasOwn(cachedStatusHashes, address) &&
      cachedStatusHashes[address] === statusHashes[index],
    statusHash: statusHashes[index]
  }))
  const changed = entries.filter(({ isCached }) => !isCached)
  return {
    addressesToFetch: changed
      .filter(({ statusHash }) => statusHash !== null)
      .map(({ address }) => address),
    observedHashes: Object.fromEntries(
      entries.map(({ address, statusHash }) => [address, statusHash])
    ),
    unusedActivity: changed
      .filter(({ statusHash }) => statusHash === null)
      .map(({ address }) => ({
        address,
        confirmedCount: 0,
        unconfirmedTxids: []
      }))
  }
}

/**
 * With a status hash cache, asks for the 32-byte status hashes first so the
 * histories of unchanged addresses are never downloaded.
 */
async function readElectrumBatch(
  client: ElectrumClient,
  batch: readonly string[],
  cachedStatusHashes: StatusHashMap | undefined,
  signal: AbortSignal | undefined
) {
  const statusHashes = cachedStatusHashes
    ? await readStatusHashes(client, batch, signal)
    : null
  if (!cachedStatusHashes || !statusHashes) {
    return {
      activity: await readHistoryActivity(client, batch, signal),
      observedHashes: {}
    }
  }
  const { addressesToFetch, observedHashes, unusedActivity } =
    compareStatusHashes(batch, statusHashes, cachedStatusHashes)
  const fetched = await readHistoryActivity(client, addressesToFetch, signal)
  return { activity: [...unusedActivity, ...fetched], observedHashes }
}

async function readElectrumActivity(
  server: Server,
  addresses: readonly string[],
  { cachedStatusHashes, onProgress, onStatusHashes, signal }: ReadOptions
): Promise<AddressActivity[]> {
  const client = await connectElectrum(server, signal)
  try {
    const activity: AddressActivity[] = []
    const observedHashes: StatusHashMap = {}
    const batches = chunk([...addresses], QUICK_CHECK_ELECTRUM_BATCH_SIZE)
    for (const [index, batch] of batches.entries()) {
      throwIfAborted(signal)
      // oxlint-disable-next-line no-await-in-loop -- one batch at a time on one socket
      const result = await readElectrumBatch(
        client,
        batch,
        cachedStatusHashes,
        signal
      )
      activity.push(...result.activity)
      Object.assign(observedHashes, result.observedHashes)
      onProgress?.(
        Math.min(
          (index + 1) * QUICK_CHECK_ELECTRUM_BATCH_SIZE,
          addresses.length
        ),
        addresses.length
      )
    }
    if (Object.keys(observedHashes).length > 0) {
      onStatusHashes?.(observedHashes)
    }
    return activity
  } finally {
    client.close()
  }
}

async function readEsploraAddress(
  esplora: Esplora,
  address: string
): Promise<AddressActivity> {
  const counts = await esplora.getAddressTxCounts(address)
  const mempoolTxs =
    counts.mempool > 0 ? await esplora.getAddressTxsInMempool(address) : []
  return {
    address,
    confirmedCount: counts.confirmed,
    unconfirmedTxids: mempoolTxs.map((tx) => tx.txid)
  }
}

async function readEsploraActivity(
  server: Server,
  addresses: readonly string[],
  { onProgress, signal }: ReadOptions
): Promise<AddressActivity[]> {
  const esplora = new Esplora(server.url)
  const activity: AddressActivity[] = []
  for (const batch of chunk(
    [...addresses],
    QUICK_CHECK_ESPLORA_PARALLEL_REQUESTS
  )) {
    throwIfAborted(signal)
    // oxlint-disable-next-line no-await-in-loop -- bounded parallel requests
    const results = await raceAbort(
      Promise.all(batch.map((address) => readEsploraAddress(esplora, address))),
      signal
    )
    activity.push(...results)
    onProgress?.(activity.length, addresses.length)
  }
  return activity
}

/**
 * What an Electrum or Esplora server reports for each address: confirmed
 * transaction count and unconfirmed txids. Bitcoin Core is not supported: its
 * wallet sync is already incremental.
 */
function readAddressActivity(
  server: Server,
  addresses: readonly string[],
  options: ReadOptions = {}
): Promise<AddressActivity[]> {
  if (addresses.length === 0) {
    return Promise.resolve([])
  }
  if (server.backend === 'electrum') {
    return readElectrumActivity(server, addresses, options)
  }
  if (server.backend === 'esplora') {
    return readEsploraActivity(server, addresses, options)
  }
  return Promise.reject(
    new Error('Quick checks need an Electrum or Esplora server')
  )
}

export { readAddressActivity }
