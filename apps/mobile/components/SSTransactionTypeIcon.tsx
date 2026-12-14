import {
  SSIconIncoming,
  SSIconIncomingLightning,
  SSIconOutgoing,
  SSIconOutgoingLightning
} from '@/components/icons'
import type { TextFontSize } from '@/styles/sizes'
import type { Transaction } from '@/types/models/Transaction'
import {
  getTransactionIconColor,
  getTransactionIconSize
} from '@/utils/transactionIcon'

type SSTransactionTypeIconProps = {
  type: Transaction['type']
  textSize?: TextFontSize
  compact?: boolean
  lightning?: boolean
  neutral?: boolean
  size?: number
}

function SSTransactionTypeIcon({
  type,
  textSize,
  compact = false,
  lightning = false,
  neutral = false,
  size
}: SSTransactionTypeIconProps) {
  const resolvedTextSize: TextFontSize = textSize ?? (compact ? 'xl' : '4xl')
  const iconSize = size ?? getTransactionIconSize(resolvedTextSize)
  const color = getTransactionIconColor(type, neutral)

  if (lightning) {
    const LightningIcon =
      type === 'receive' ? SSIconIncomingLightning : SSIconOutgoingLightning
    return (
      <LightningIcon
        height={iconSize}
        width={iconSize}
        color={color}
        boltColor={color}
      />
    )
  }

  const Icon = type === 'receive' ? SSIconIncoming : SSIconOutgoing
  return <Icon height={iconSize} width={iconSize} color={color} />
}

export default SSTransactionTypeIcon
