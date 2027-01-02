/**
 * Wallet-level privacy audit of a synced account: the account's own history
 * scored as a whole (address reuse, UTXO hygiene, change exposure, merges of
 * toxic change, peel chains, linkage clusters).
 */
import type { Account } from '@/types/models/Account'

import { toWalletAddressInfos } from './adapters/walletAdapter'
import { auditWallet } from './wallet/wallet-audit'
import { buildWalletGraph, utxoOrigins } from './wallet/wallet-behavior'
import type { OriginCounts } from './wallet/wallet-behavior'
import { buildClusters } from './wallet/wallet-clusters'
import type { WalletClusters } from './wallet/wallet-clusters'
import type { WalletAddressInfo } from './wallet/wallet-types'

export type AccountPrivacyAudit = {
  score: number
  grade: ReturnType<typeof auditWallet>['grade']
  findings: ReturnType<typeof auditWallet>['findings']
  activeAddresses: number
  reusedAddresses: number
  totalTxs: number
  totalUtxos: number
  totalBalance: number
  dustUtxos: number
  utxoOrigins: OriginCounts
  clusters: WalletClusters
  infos: WalletAddressInfo[]
}

export function auditAccount(account: Account): AccountPrivacyAudit {
  const infos = toWalletAddressInfos(account)
  const audit = auditWallet(infos)
  const graph = buildWalletGraph(infos)

  return {
    ...audit,
    clusters: buildClusters(graph),
    infos,
    utxoOrigins: utxoOrigins(graph, infos)
  }
}

/**
 * A stable key for the account's synced state: the audit is recomputed only
 * when the account's transactions, UTXOs or addresses change.
 */
export function accountAuditFingerprint(account: Account) {
  const parts = [
    account.lastSyncedAt?.getTime() ?? 0,
    account.transactions.length,
    account.utxos.length,
    account.addresses.length,
    account.summary.balance,
    account.summary.satsInMempool
  ]
  return parts.join(':')
}
