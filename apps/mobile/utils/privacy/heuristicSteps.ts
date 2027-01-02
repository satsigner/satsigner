/**
 * Heuristic ids and labels, kept apart from the implementations so UI that
 * only needs the list does not pull the analysis engine.
 *
 * Copied from am-i-exposed (MIT) — see LICENSE.am-i-exposed.
 */

export const TX_HEURISTIC_META = [
  { id: 'coinbase', label: 'Coinbase detection' },
  { id: 'h1', label: 'Round amounts' },
  { id: 'h2', label: 'Change detection' },
  { id: 'h3', label: 'Common input ownership' },
  { id: 'h4', label: 'CoinJoin detection' },
  { id: 'h5', label: 'Transaction entropy' },
  { id: 'h6', label: 'Fee fingerprinting' },
  { id: 'h7', label: 'OP_RETURN metadata' },
  { id: 'h11', label: 'Wallet fingerprinting' },
  { id: 'anon', label: 'Anonymity sets' },
  { id: 'timing', label: 'Timing analysis' },
  { id: 'script', label: 'Script type analysis' },
  { id: 'dust', label: 'Dust output detection' },
  { id: 'dust-spend', label: 'Dust spending detection' },
  { id: 'h17', label: 'Multisig/escrow detection' },
  { id: 'peel', label: 'Peel chain detection' },
  { id: 'consolidation', label: 'Consolidation patterns' },
  { id: 'unnecessary', label: 'Unnecessary inputs' },
  { id: 'tx0', label: 'CoinJoin premix (tx0)' },
  { id: 'bip69', label: 'BIP69 ordering' },
  { id: 'bip47', label: 'BIP47 notification detection' },
  { id: 'exchange', label: 'Exchange pattern detection' },
  { id: 'coinsel', label: 'Coin selection patterns' },
  { id: 'witness', label: 'Witness data analysis' },
  { id: 'postmix', label: 'Post-mix consolidation' },
  { id: 'ricochet', label: 'Ricochet detection' },
  { id: 'utxo-age', label: 'UTXO age spread' }
] as const

export const ADDRESS_HEURISTIC_META = [
  { id: 'h8', label: 'Address reuse' },
  { id: 'h9', label: 'UTXO analysis' },
  { id: 'h10', label: 'Address type' },
  { id: 'spending', label: 'Spending patterns' },
  { id: 'recurring', label: 'Recurring payment detection' },
  { id: 'highactivity', label: 'High activity detection' }
] as const

export type TxHeuristicId = (typeof TX_HEURISTIC_META)[number]['id']

export type AddressHeuristicId = (typeof ADDRESS_HEURISTIC_META)[number]['id']
