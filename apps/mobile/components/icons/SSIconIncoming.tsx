import Svg, { G, Path } from 'react-native-svg'
import type { SvgProps } from 'react-native-svg'

import { Colors } from '@/styles'

type IconProps = Pick<SvgProps, 'width' | 'height'> & {
  color?: string
}

export default function SSIconIncoming({
  width,
  height,
  color = Colors.mainGreen
}: IconProps) {
  return (
    <Svg width={width} height={height} viewBox="0 0 16 16">
      <G id="incoming" transform="translate(-0.5)">
        <Path
          id="Path_10"
          data-name="Path 10"
          d="M8.5.5V11m0,0L11,8.5M8.5,11,6,8.5"
          fill="none"
          stroke={color}
          strokeWidth="1"
        />
        <Path
          id="Path_11"
          data-name="Path 11"
          d="M4,2a7.5,7.5,0,1,0,9,0"
          fill="none"
          stroke={color}
          strokeWidth="1"
        />
      </G>
    </Svg>
  )
}
