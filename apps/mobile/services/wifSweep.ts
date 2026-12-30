import { broadcastRawTransaction } from '@/api/broadcast'
import ElectrumClient from '@/api/electrum'
import { electrumRefusalText } from '@/api/electrumRefusal'
import Esplora from '@/api/esplora'
import { t } from '@/locales'
import { reserveFreshReceiveAddress } from '@/services/accountReceiveAddress'
import type {
  SweepCandidateAddress,
  SweepKeyScan,
  SweepUtxo,
  WifSweepRequest,
  WifSweepResult
} from '@/types/models/WifSweep'
import type { Network, Server } from '@/types/settings/blockchain'
import {
  buildSignedSweepTransaction,
  deriveSweepCandidateAddresses
} from '@/utils/wifSweep'

type SweepUtxoEntry = {
  candidate: SweepCandidateAddress
  txid: string
  vout: number
  value: number
}

type DiscoverSweepUtxosParams = {
  privateKeyHex: string
  compressed: boolean
  network: Network
  server: Server
}

function entryToSweepUtxo(
  { candidate, txid, value, vout }: SweepUtxoEntry,
  rawTxById: ReadonlyMap<string, string>
): SweepUtxo {
  return {
    address: candidate.address,
    outputScript: candidate.outputScript,
    rawTxHex:
      candidate.scriptType === 'P2PKH' ? rawTxById.get(txid) : undefined,
    redeemScript: candidate.redeemScript,
    scriptType: candidate.scriptType,
    txid,
    value,
    vout
  }
}

// Legacy P2PKH inputs are signed against their whole previous transaction.
async function entriesToSweepUtxos(
  entries: readonly SweepUtxoEntry[],
  fetchRawTxs: (txids: string[]) => Promise<string[]>
): Promise<SweepUtxo[]> {
  const p2pkhTxids = [
    ...new Set(
      entries
        .filter((entry) => entry.candidate.scriptType === 'P2PKH')
        .map((entry) => entry.txid)
    )
  ]
  const rawTxs = await fetchRawTxs(p2pkhTxids)
  const rawTxById = new Map(
    p2pkhTxids.map((txid, index) => [txid, rawTxs[index]])
  )
  return entries.map((entry) => entryToSweepUtxo(entry, rawTxById))
}

async function discoverViaEsplora(
  candidates: readonly SweepCandidateAddress[],
  serverUrl: string
): Promise<SweepUtxo[]> {
  const esplora = new Esplora(serverUrl)
  const entriesByCandidate = await Promise.all(
    candidates.map(async (candidate) => {
      const utxos = await esplora.getAddressUtxos(candidate.address)
      return utxos.map(({ txid, value, vout }) => ({
        candidate,
        txid,
        value,
        vout
      }))
    })
  )
  return entriesToSweepUtxos(entriesByCandidate.flat(), (txids) =>
    Promise.all(txids.map((txid) => esplora.getTxHex(txid)))
  )
}

async function discoverViaElectrum(
  candidates: readonly SweepCandidateAddress[],
  server: Server,
  network: Network
): Promise<SweepUtxo[]> {
  const client = await ElectrumClient.initClientFromUrl(server.url, network)
  try {
    const entries: SweepUtxoEntry[] = []
    for (const candidate of candidates) {
      const utxos = await client.getAddressUtxos(candidate.address)
      entries.push(
        ...utxos.map((utxo) => ({
          candidate,
          txid: utxo.tx_hash,
          value: utxo.value,
          vout: utxo.tx_pos
        }))
      )
    }
    const sweepUtxos = await entriesToSweepUtxos(entries, (txids) =>
      client.getTransactions(txids)
    )
    return sweepUtxos
  } finally {
    client.close()
  }
}

export function discoverSweepUtxos({
  privateKeyHex,
  compressed,
  network,
  server
}: DiscoverSweepUtxosParams): Promise<SweepUtxo[]> {
  const candidates = deriveSweepCandidateAddresses(
    privateKeyHex,
    compressed,
    network
  )
  if (candidates.length === 0) {
    return Promise.resolve([])
  }

  if (server.backend === 'esplora') {
    return discoverViaEsplora(candidates, server.url)
  }
  if (server.backend === 'electrum') {
    return discoverViaElectrum(candidates, server, network)
  }
  return Promise.reject(new Error(t('account.sweep.error.unsupportedServer')))
}

function scanErrorMessage(error: unknown): string {
  const refusal = electrumRefusalText(error)
  if (refusal) {
    return refusal
  }
  return error instanceof Error
    ? error.message
    : t('account.sweep.error.scanFailed')
}

export async function scanSweepKey(
  params: DiscoverSweepUtxosParams
): Promise<SweepKeyScan> {
  const { compressed, privateKeyHex, server } = params
  const source = { compressed, privateKeyHex, serverUrl: server.url }
  try {
    const utxos = await discoverSweepUtxos(params)
    return { ...source, error: '', utxos }
  } catch (error) {
    return { ...source, error: scanErrorMessage(error), utxos: [] }
  }
}

export async function executeWifSweep({
  utxos,
  privateKeyHex,
  compressed,
  destinationAccount,
  feeRateSatPerVb,
  network,
  server
}: WifSweepRequest): Promise<WifSweepResult> {
  const destinationAddress =
    await reserveFreshReceiveAddress(destinationAccount)
  const signed = buildSignedSweepTransaction({
    compressed,
    destinationAddress,
    feeRateSatPerVb,
    network,
    privateKeyHex,
    utxos
  })
  const txid = await broadcastRawTransaction(signed.txHex, server, network)
  return {
    destinationAddress,
    feeSats: signed.feeSats,
    receiveSats: signed.receiveSats,
    txid: txid || signed.txid
  }
}
