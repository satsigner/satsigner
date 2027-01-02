/**
 * Adapter boundary: a synced Satsigner account → the wallet-level analysis
 * input. Every address carries the transactions touching it, its unspent
 * outputs, and address stats counted from the account's own history
 * (Satsigner does not store mempool.space counters).
 */
import type { Account } from '@/types/models/Account'

import type { AnalysisTx } from '../analysisTypes'
import type { WalletAddressInfo } from '../wallet/wallet-types'
import { indexTransactions, toAnalysisTx } from './accountTxAdapter'

const NO_STATS = {
  funded_txo_count: 0,
  funded_txo_sum: 0,
  spent_txo_count: 0,
  spent_txo_sum: 0,
  tx_count: 0
}

export function toWalletAddressInfos(account: Account): WalletAddressInfo[] {
  const transactionsById = indexTransactions(account.transactions)
  const analysisTxs = account.transactions.map((transaction) =>
    toAnalysisTx(transaction, { transactionsById, utxos: account.utxos })
  )

  return account.addresses.map((address) => {
    const txs = analysisTxs.filter((tx) => touchesAddress(tx, address.address))

    return {
      address: address.address,
      addressData: {
        address: address.address,
        chain_stats: {
          ...NO_STATS,
          funded_txo_count: countFundingTxs(txs, address.address),
          funded_txo_sum: sumFundingOutputs(txs, address.address),
          tx_count: txs.length
        },
        mempool_stats: NO_STATS
      },
      isChange: address.keychain === 'internal',
      txs,
      utxos: account.utxos
        .filter((utxo) => utxo.addressTo === address.address)
        .map((utxo) => ({
          status: { confirmed: true },
          txid: utxo.txid,
          value: utxo.value,
          vout: utxo.vout
        }))
    }
  })
}

function touchesAddress(tx: AnalysisTx, address: string) {
  const paysAddress = tx.vout.some(
    (output) => output.scriptpubkey_address === address
  )
  if (paysAddress) {
    return true
  }
  return tx.vin.some((input) => input.prevout?.scriptpubkey_address === address)
}

function countFundingTxs(txs: AnalysisTx[], address: string) {
  return txs.filter((tx) => paysAddress(tx, address)).length
}

function sumFundingOutputs(txs: AnalysisTx[], address: string) {
  let total = 0
  for (const tx of txs) {
    for (const output of tx.vout) {
      if (output.scriptpubkey_address === address) {
        total += output.value
      }
    }
  }
  return total
}

function paysAddress(tx: AnalysisTx, address: string) {
  return tx.vout.some((output) => output.scriptpubkey_address === address)
}
