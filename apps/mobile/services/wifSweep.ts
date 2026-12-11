import { broadcastRawTransaction } from '@/api/broadcast'
import ElectrumClient from '@/api/electrum'
import Esplora from '@/api/esplora'
import { reserveFreshReceiveAddress } from '@/services/accountReceiveAddress'
import type { Account } from '@/types/models/Account'
import type {
  SweepCandidateAddress,
  SweepUtxo,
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

type ExecuteWifSweepParams = {
  utxos: readonly SweepUtxo[]
  privateKeyHex: string
  compressed: boolean
  destinationAccount: Account
  feeRateSatPerVb: number
  network: Network
  server: Server
}

async function discoverViaEsplora(
  candidates: readonly SweepCandidateAddress[],
  serverUrl: string
): Promise<SweepUtxo[]> {
  const esplora = new Esplora(serverUrl)
  const found: SweepUtxo[] = []

  const results = await Promise.all(
    candidates.map(async (candidate) => ({
      candidate,
      utxos: await esplora.getAddressUtxos(candidate.address)
    }))
  )

  const p2pkhTxids = new Set<string>()
  for (const { candidate, utxos } of results) {
    if (candidate.scriptType === 'P2PKH') {
      for (const utxo of utxos) {
        p2pkhTxids.add(utxo.txid)
      }
    }
  }

  const rawTxById = new Map<string, string>()
  await Promise.all(
    [...p2pkhTxids].map(async (txid) => {
      const hex = await esplora.getTxHex(txid)
      rawTxById.set(txid, hex)
    })
  )

  for (const { candidate, utxos } of results) {
    for (const utxo of utxos) {
      found.push({
        address: candidate.address,
        outputScript: candidate.outputScript,
        rawTxHex:
          candidate.scriptType === 'P2PKH'
            ? rawTxById.get(utxo.txid)
            : undefined,
        redeemScript: candidate.redeemScript,
        scriptType: candidate.scriptType,
        txid: utxo.txid,
        value: utxo.value,
        vout: utxo.vout
      })
    }
  }

  return found
}

async function discoverViaElectrum(
  candidates: readonly SweepCandidateAddress[],
  server: Server,
  network: Network
): Promise<SweepUtxo[]> {
  const client = await ElectrumClient.initClientFromUrl(server.url, network)
  try {
    const found: SweepUtxo[] = []
    const p2pkhTxids = new Set<string>()
    const entries: SweepUtxoEntry[] = []

    for (const candidate of candidates) {
      const utxos = await client.getAddressUtxos(candidate.address)
      for (const utxo of utxos) {
        entries.push({
          candidate,
          txid: utxo.tx_hash,
          value: utxo.value,
          vout: utxo.tx_pos
        })
        if (candidate.scriptType === 'P2PKH') {
          p2pkhTxids.add(utxo.tx_hash)
        }
      }
    }

    const rawTxById = new Map<string, string>()
    if (p2pkhTxids.size > 0) {
      const txidList = [...p2pkhTxids]
      const rawTxs = await client.getTransactions(txidList)
      for (const [index, txid] of txidList.entries()) {
        rawTxById.set(txid, rawTxs[index])
      }
    }

    for (const entry of entries) {
      found.push({
        address: entry.candidate.address,
        outputScript: entry.candidate.outputScript,
        rawTxHex:
          entry.candidate.scriptType === 'P2PKH'
            ? rawTxById.get(entry.txid)
            : undefined,
        redeemScript: entry.candidate.redeemScript,
        scriptType: entry.candidate.scriptType,
        txid: entry.txid,
        value: entry.value,
        vout: entry.vout
      })
    }

    return found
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
  return Promise.reject(
    new Error('Sweeping private keys requires an Electrum or Esplora server.')
  )
}

export async function executeWifSweep({
  utxos,
  privateKeyHex,
  compressed,
  destinationAccount,
  feeRateSatPerVb,
  network,
  server
}: ExecuteWifSweepParams): Promise<WifSweepResult> {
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
