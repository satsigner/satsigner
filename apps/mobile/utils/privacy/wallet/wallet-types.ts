/**
 * Wallet-level analysis input: one entry per wallet address, with the address
 * stats the audit reads, the transactions touching it and its unspent outputs.
 *
 * Copied from am-i-exposed (MIT) — see LICENSE.am-i-exposed. The upstream
 * `derived` field (a BIP32 descriptor derivation) is just the address here:
 * Satsigner already knows its own addresses.
 */
import type {
  AnalysisAddress,
  AnalysisTx,
  AnalysisUtxo
} from '../analysisTypes'

export type WalletAddressInfo = {
  address: string
  /** True for an internal (change) keychain address. */
  isChange: boolean
  addressData: AnalysisAddress | null
  txs: AnalysisTx[]
  utxos: AnalysisUtxo[]
}
