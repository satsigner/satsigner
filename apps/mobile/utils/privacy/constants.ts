/**
 * Constants used by the ported am-i-exposed heuristics.
 * Copied from am-i-exposed (MIT) — see LICENSE.am-i-exposed.
 */

/** Number of satoshis per bitcoin. */
export const SATS_PER_BTC = 100_000_000

/** Basic format validation for Bitcoin addresses (all networks). */
export const ADDR_RE = /^[a-zA-Z0-9]{25,90}$/

/** Format validation for transaction IDs (64 hex chars). */
export const TXID_RE = /^[a-fA-F0-9]{64}$/

/**
 * Small output threshold in satoshis for anonymity set estimation and general
 * "tiny output" filtering. Deliberately broader than the protocol dust limit
 * (294 sats for P2WPKH, 546 for P2PKH). The per-type protocol dust limits are
 * enforced separately by the dust-output heuristic.
 */
export const DUST_THRESHOLD = 1000

/** P2PKH dust limit in satoshis (Bitcoin Core's minimum relay output value). */
export const P2PKH_DUST_LIMIT = 546

/**
 * Toxic change threshold in satoshis. UTXOs below this value but above dust
 * are economically marginal and privacy-risky.
 */
export const TOXIC_CHANGE_THRESHOLD = 10_000

/** Whirlpool coordinator era. */
export type WhirlpoolEra = 'samourai' | 'ashigaru'

/** Pool metadata for a Whirlpool denomination. */
export type WhirlpoolPool = {
  /** Pool denomination in satoshis. */
  sats: number
  /** Coordinator/wallet ecosystem that runs this pool. */
  era: WhirlpoolEra
  /** Unix seconds when this pool became available. */
  activeFrom: number
  /** Unix seconds when this pool was retired (undefined = still active). */
  retiredAt?: number
}

/** April 24 2024 00:00:00 UTC - Samourai Wallet seizure. */
export const SAMOURAI_SEIZURE_TS = 1_713_916_800

/** June 23 2025 00:00:00 UTC - Ashigaru Whirlpool launch. */
export const ASHIGARU_LAUNCH_TS = 1_750_636_800

/**
 * Whirlpool pool registry. Samourai-era and Ashigaru-era pool sizes are
 * disjoint sets, so the denomination alone is a deterministic signal of which
 * coordinator/wallet ecosystem produced the transaction.
 */
export const WHIRLPOOL_POOLS: WhirlpoolPool[] = [
  {
    activeFrom: 1_609_459_200,
    era: 'samourai',
    retiredAt: SAMOURAI_SEIZURE_TS,
    sats: 100_000
  },
  {
    activeFrom: 1_555_632_000,
    era: 'samourai',
    retiredAt: SAMOURAI_SEIZURE_TS,
    sats: 1_000_000
  },
  {
    activeFrom: 1_555_632_000,
    era: 'samourai',
    retiredAt: SAMOURAI_SEIZURE_TS,
    sats: 5_000_000
  },
  {
    activeFrom: 1_555_632_000,
    era: 'samourai',
    retiredAt: 1_672_531_200,
    sats: 50_000_000
  },
  { activeFrom: ASHIGARU_LAUNCH_TS, era: 'ashigaru', sats: 2_500_000 },
  { activeFrom: ASHIGARU_LAUNCH_TS, era: 'ashigaru', sats: 25_000_000 }
]

/** Flat array of pool sizes for "is this a known whirlpool denom" checks. */
export const WHIRLPOOL_DENOMS: number[] = WHIRLPOOL_POOLS.map(
  (pool) => pool.sats
)
