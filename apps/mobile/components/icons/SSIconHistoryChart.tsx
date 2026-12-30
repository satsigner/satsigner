import Svg, { Path } from 'react-native-svg'
import type { SvgProps } from 'react-native-svg'

import { Colors } from '@/styles'
import type { NavMenuItemIconProps } from '@/types/navigation/navMenu'

type IconProps = Pick<SvgProps, 'width' | 'height' | 'stroke' | 'color'>

export default function SSIconHistoryChart({
  width = 17,
  height = 10,
  color,
  stroke = Colors.gray[200]
}: IconProps & NavMenuItemIconProps) {
  return (
    <Svg
      width={width}
      height={height}
      viewBox="0 0 17 10"
      fill="none"
      stroke={color ?? stroke}
    >
      <Path d="M0.605469 9.00007H4.47669V2.00007H9.07376V5.9566H10.8884V0.500031L12.9299 0.5V2.98917H16.1055" />
    </Svg>
  )
}
