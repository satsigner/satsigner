import type {
  LegacyPayjoinBoardDestination,
  PayjoinBoardDestination
} from '@/types/payjoin'

/** Whether the QR pays the board address itself, not the boarding wallet. */
function isLegacyPayjoinBoard(
  board: PayjoinBoardDestination | undefined
): board is LegacyPayjoinBoardDestination {
  return !!board && 'expiryHeight' in board
}

export { isLegacyPayjoinBoard }
