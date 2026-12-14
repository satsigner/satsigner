import {
  SSIconBoardCircle,
  SSIconOffboardCircle,
  SSIconRefresh
} from '@/components/icons'
import SSTransactionTypeIcon from '@/components/SSTransactionTypeIcon'
import { Colors } from '@/styles'
import type { ArkMovementKind } from '@/types/models/Ark'

type SSArkMovementIconProps = {
  kind: ArkMovementKind
  isLightning: boolean
  size: number
  neutral?: boolean
}

function SSArkMovementIcon({
  kind,
  isLightning,
  size,
  neutral = false
}: SSArkMovementIconProps) {
  if (kind === 'refresh') {
    return <SSIconRefresh height={size} width={size} />
  }
  if (kind === 'board') {
    return (
      <SSIconBoardCircle
        height={size}
        width={size}
        stroke={neutral ? Colors.gray[400] : Colors.mutedGreen}
      />
    )
  }
  if (kind === 'offboard') {
    return (
      <SSIconOffboardCircle
        height={size}
        width={size}
        stroke={neutral ? Colors.gray[400] : Colors.mutedRed}
      />
    )
  }
  return (
    <SSTransactionTypeIcon
      type={kind === 'receive' ? 'receive' : 'send'}
      lightning={isLightning}
      neutral={neutral}
      size={size}
    />
  )
}

export default SSArkMovementIcon
