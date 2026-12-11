import { Colors, Sizes } from '@/styles'
import type { TextFontSize } from '@/styles/sizes'

export type TransactionIconDirection = 'receive' | 'send'

const TRANSACTION_ICON_SIZE_RATIO = 0.72

export function getTransactionIconSize(textSize: TextFontSize): number {
  return Math.round(Sizes.text.fontSize[textSize] * TRANSACTION_ICON_SIZE_RATIO)
}

export function getTransactionIconColor(
  type: TransactionIconDirection,
  neutral = false
): string {
  if (neutral) {
    return Colors.gray[400]
  }
  return type === 'receive' ? Colors.mutedGreen : Colors.mutedRed
}
