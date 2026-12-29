import {
  HALVING_INTERVAL,
  MAINNET_HALVING_DATES,
  TARGET_BLOCK_TIME_SECONDS
} from '@/constants/consensus'
import { MS_PER_SECOND } from '@/constants/time'
import type { Network } from '@/types/settings/blockchain'
import { formatDate } from '@/utils/format'

const UNKNOWN_DATE = '--'

function halvingDateLabel(
  epoch: number,
  height: number | null,
  network: Network
): string {
  const isMainnet = network === 'bitcoin'
  if (isMainnet && epoch in MAINNET_HALVING_DATES) {
    return formatDate(MAINNET_HALVING_DATES[epoch])
  }
  if (height === null) {
    return UNKNOWN_DATE
  }

  const blocksUntil = epoch * HALVING_INTERVAL - height
  if (blocksUntil <= 0) {
    return UNKNOWN_DATE
  }

  const msUntil = blocksUntil * TARGET_BLOCK_TIME_SECONDS * MS_PER_SECOND
  return `~${formatDate(Date.now() + msUntil)}`
}

export { halvingDateLabel }
