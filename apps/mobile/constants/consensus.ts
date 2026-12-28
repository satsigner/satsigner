import { SATS_PER_BITCOIN } from '@/constants/btc'

export const HALVING_INTERVAL = 210_000
export const DIFFICULTY_ADJUSTMENT_INTERVAL = 2016
export const TARGET_BLOCK_TIME_SECONDS = 600
export const INITIAL_SUBSIDY_SATS = 50 * SATS_PER_BITCOIN
export const MAX_SUPPLY_SATS = 21_000_000 * SATS_PER_BITCOIN

export const MAINNET_HALVING_DATES: Record<number, string> = {
  0: '2009-01-03',
  1: '2012-11-28',
  2: '2016-07-09',
  3: '2020-05-11',
  4: '2024-04-19'
}
