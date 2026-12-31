import type { MempoolOracle } from '@/api/blockchain'
import ElectrumClient from '@/api/electrum'
import Esplora from '@/api/esplora'
import BitcoinRpc from '@/api/rpc'
import type { TxStatus } from '@/types/models/Blockchain'
import type {
  ExplorerTransaction,
  ExplorerTxInput,
  ExplorerTxOutput,
  ExplorerTxStatus
} from '@/types/models/ExplorerTransaction'
import type {
  Backend,
  Network,
  RpcCredentials
} from '@/types/settings/blockchain'
import { getConfirmations } from '@/utils/confirmations'
import { withExplorerTimeout } from '@/utils/explorerTimeout'
import { explorerTxFromHex } from '@/utils/explorerTxFromHex'
import { weightToVsize } from '@/utils/transaction'

export type ExplorerLoadingPhase = string | null

const SHORT_URL_MAX_LENGTH = 40
const SHORT_URL_PREFIX_LENGTH = 20
const SHORT_URL_SUFFIX_LENGTH = 12
const TXID_PREVIEW_LENGTH = 8
const OP_RETURN_PREFIX = '6a'

function shortenUrl(url: string): string {
  if (url.length <= SHORT_URL_MAX_LENGTH) {
    return url
  }
  return `${url.slice(0, SHORT_URL_PREFIX_LENGTH)}...${url.slice(-SHORT_URL_SUFFIX_LENGTH)}`
}

function previewTxid(txid: string): string {
  return `${txid.slice(0, TXID_PREVIEW_LENGTH)}...${txid.slice(-TXID_PREVIEW_LENGTH)}`
}

function deriveBlockHeight(
  confirmations: number | undefined,
  tipHeight: number | null
): number | undefined {
  if (
    confirmations === undefined ||
    confirmations <= 0 ||
    tipHeight === null ||
    tipHeight < confirmations
  ) {
    return undefined
  }
  return tipHeight - confirmations + 1
}

function findHistoryProbeOutput(
  outputs: ExplorerTxOutput[]
): ExplorerTxOutput | undefined {
  const withAddress = outputs.find((out) => Boolean(out.address) && out.script)
  if (withAddress) {
    return withAddress
  }
  return outputs.find(
    (out) =>
      out.script.length > 0 &&
      !out.script.toLowerCase().startsWith(OP_RETURN_PREFIX)
  )
}

async function resolveElectrumFallbackStatus(
  client: ElectrumClient,
  tx: ExplorerTransaction
): Promise<ExplorerTxStatus | undefined> {
  const probeOutput = findHistoryProbeOutput(tx.outputs)
  if (!probeOutput) {
    return undefined
  }

  try {
    const [history, header] = await Promise.all([
      client.getScriptHashHistory(probeOutput.script),
      client.subscribeToBlockHeaders().catch(() => null)
    ])
    const match = history.find(
      (entry) => entry.tx_hash.toLowerCase() === tx.txid.toLowerCase()
    )
    if (!match) {
      return undefined
    }
    if (match.height <= 0) {
      return { confirmations: 0, confirmed: false }
    }
    const tipHeight = header?.height ?? 0
    const confirmations = getConfirmations(match.height, tipHeight) ?? undefined
    const blockTime = await client
      .getBlockTimestamp(match.height)
      .catch(() => undefined)
    return {
      blockHeight: match.height,
      blockTime,
      confirmations,
      confirmed: true
    }
  } catch {
    return undefined
  }
}

export async function fetchExplorerTransactionFromElectrum(
  txid: string,
  url: string,
  network: Network,
  onPhase: (phase: ExplorerLoadingPhase) => void
): Promise<ExplorerTransaction> {
  onPhase(`Connecting to ${shortenUrl(url)}`)
  const client = await ElectrumClient.initClientFromUrl(
    url,
    network,
    'explorer'
  )
  try {
    onPhase(`Loading ${previewTxid(txid)}`)
    try {
      const verbose = await client.getTransactionVerbose(txid)
      const tx = explorerTxFromHex(verbose.hex, network)
      const needsBlockHeight =
        verbose.confirmed &&
        verbose.blockHeight === undefined &&
        verbose.confirmations !== undefined &&
        verbose.confirmations > 0
      const header = needsBlockHeight
        ? await client.subscribeToBlockHeaders().catch(() => null)
        : null
      const blockHeight =
        verbose.blockHeight ??
        deriveBlockHeight(verbose.confirmations, header?.height ?? null)

      return {
        ...tx,
        status: {
          blockHash: verbose.blockHash,
          blockHeight,
          blockTime: verbose.blockTime,
          confirmations: verbose.confirmations,
          confirmed: verbose.confirmed
        }
      }
    } catch {
      // Some minimal Electrum servers disable verbose=true; fall back to raw hex
      // and best-effort scripthash history lookup on the same connection.
      const rawHex = await client.getTransactionRaw(txid)
      const tx = explorerTxFromHex(rawHex, network)
      const status = await resolveElectrumFallbackStatus(client, tx)
      return status ? { ...tx, status } : tx
    }
  } finally {
    client.close()
  }
}

export async function fetchExplorerTransactionFromEsplora(
  txid: string,
  url: string,
  onPhase: (phase: ExplorerLoadingPhase) => void
): Promise<ExplorerTransaction> {
  onPhase(`Loading ${previewTxid(txid)} from ${shortenUrl(url)}`)
  const esplora = new Esplora(url, 'explorer')
  const [tx, hexResult, tipHeight] = await Promise.all([
    esplora.getTxInfo(txid),
    esplora.getTxHex(txid).catch(() => null),
    esplora.getLatestBlockHeight().catch(() => null)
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

  const { confirmed } = tx.status
  const blockHeight = confirmed ? tx.status.block_height : undefined
  const confirmations = confirmed
    ? blockHeight !== undefined && tipHeight !== null
      ? (getConfirmations(blockHeight, tipHeight) ?? undefined)
      : undefined
    : 0

  return {
    hex: hexResult?.trim() || undefined,
    inputs,
    isCoinbase: tx.vin[0]?.is_coinbase ?? false,
    isSegwit: tx.vin.some((inp) => inp.witness && inp.witness.length > 0),
    locktime: tx.locktime,
    outputs,
    size: tx.size,
    status: {
      blockHash: confirmed ? tx.status.block_hash : undefined,
      blockHeight,
      blockTime: confirmed ? tx.status.block_time : undefined,
      confirmations,
      confirmed
    },
    txid: tx.txid,
    version: tx.version,
    vsize: weightToVsize(tx.weight),
    weight: tx.weight
  }
}

export async function fetchExplorerTransactionFromRpc(
  txid: string,
  url: string,
  network: Network,
  rpcCredentials: RpcCredentials | undefined,
  onPhase: (phase: ExplorerLoadingPhase) => void
): Promise<ExplorerTransaction> {
  onPhase(`Loading ${previewTxid(txid)} from ${shortenUrl(url)}`)
  const rpc = new BitcoinRpc(
    url,
    rpcCredentials?.username ?? '',
    rpcCredentials?.password ?? '',
    'explorer'
  )

  try {
    const [rpcTx, tipHeight] = await Promise.all([
      rpc.getRawTransaction(txid),
      rpc.getBlockCount().catch(() => null)
    ])
    const tx = explorerTxFromHex(rpcTx.hex, network)
    const confirmed =
      (rpcTx.confirmations !== undefined && rpcTx.confirmations > 0) ||
      Boolean(rpcTx.blockhash)
    const confirmations = confirmed ? rpcTx.confirmations : 0
    const blockHeight = confirmed
      ? deriveBlockHeight(confirmations, tipHeight)
      : undefined

    return {
      ...tx,
      status: {
        blockHash: confirmed ? rpcTx.blockhash : undefined,
        blockHeight,
        blockTime: confirmed ? (rpcTx.blocktime ?? rpcTx.time) : undefined,
        confirmations,
        confirmed
      }
    }
  } catch {
    const hex = await rpc.getRawTransactionHex(txid)
    return explorerTxFromHex(hex, network)
  }
}

export async function fetchExplorerTransactionFromMempool(
  txid: string,
  oracle: Pick<MempoolOracle, 'baseUrl' | 'getTransactionHex'>,
  network: Network,
  onPhase: (phase: ExplorerLoadingPhase) => void
): Promise<ExplorerTransaction> {
  onPhase(`Loading ${previewTxid(txid)} from mempool.space`)

  // Prefer JSON so we get prevouts and confirmation status directly.
  try {
    return await fetchExplorerTransactionFromEsplora(
      txid,
      oracle.baseUrl,
      onPhase
    )
  } catch {
    // Schema mismatch or transient error: fall back to raw hex.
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

export function fetchExplorerTransaction(
  txid: string,
  url: string,
  backend: Backend,
  network: Network,
  onPhase: (phase: ExplorerLoadingPhase) => void,
  rpcCredentials?: RpcCredentials
): Promise<ExplorerTransaction> {
  if (backend === 'electrum') {
    return withExplorerTimeout(
      fetchExplorerTransactionFromElectrum(txid, url, network, onPhase),
      url
    )
  }
  if (backend === 'rpc') {
    return withExplorerTimeout(
      fetchExplorerTransactionFromRpc(
        txid,
        url,
        network,
        rpcCredentials,
        onPhase
      ),
      url
    )
  }
  return withExplorerTimeout(
    fetchExplorerTransactionFromEsplora(txid, url, onPhase),
    url
  )
}

/**
 * Resolves the best-known confirmation status for display by preferring the
 * backend's status and filling missing fields (or falling back) from optional
 * mempool.space enrichment and tip height.
 */
export function resolveExplorerTxStatus(
  txStatus: ExplorerTxStatus | undefined,
  enrichmentStatus: TxStatus | undefined,
  tipHeight: number | undefined
): ExplorerTxStatus | undefined {
  if (!txStatus && !enrichmentStatus) {
    return undefined
  }

  const confirmed = txStatus?.confirmed ?? enrichmentStatus?.confirmed ?? false
  const enrichmentHeight =
    enrichmentStatus?.confirmed && enrichmentStatus.block_height > 0
      ? enrichmentStatus.block_height
      : undefined
  const blockHeight = confirmed
    ? (txStatus?.blockHeight ?? enrichmentHeight)
    : undefined

  const enrichmentTime =
    enrichmentStatus?.confirmed && enrichmentStatus.block_time > 0
      ? enrichmentStatus.block_time
      : undefined
  const blockTime = confirmed
    ? (txStatus?.blockTime ?? enrichmentTime)
    : undefined

  const enrichmentHash =
    enrichmentStatus?.confirmed && enrichmentStatus.block_hash
      ? enrichmentStatus.block_hash
      : undefined
  const blockHash = confirmed
    ? (txStatus?.blockHash ?? enrichmentHash)
    : undefined

  const computedConfirmations =
    confirmed && blockHeight !== undefined && tipHeight !== undefined
      ? (getConfirmations(blockHeight, tipHeight) ?? undefined)
      : undefined
  const confirmations = confirmed
    ? (txStatus?.confirmations ?? computedConfirmations)
    : 0

  return {
    blockHash,
    blockHeight,
    blockTime,
    confirmations,
    confirmed
  }
}
