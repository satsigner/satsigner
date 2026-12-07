import { SSIconIncoming, SSIconOutgoing } from '@/components/icons'
import { Colors } from '@/styles'
import type { Transaction } from '@/types/models/Transaction'

const ICON_SIZE = {
  compact: 12,
  default: 21
} as const

type SSTransactionTypeIconProps = {
  type: Transaction['type']
  compact?: boolean
}

function SSTransactionTypeIcon({
  type,
  compact = false
}: SSTransactionTypeIconProps) {
  const size = compact ? ICON_SIZE.compact : ICON_SIZE.default
  const Icon = type === 'receive' ? SSIconIncoming : SSIconOutgoing

  return <Icon height={size} width={size} color={Colors.gray[300]} />
}

export default SSTransactionTypeIcon
