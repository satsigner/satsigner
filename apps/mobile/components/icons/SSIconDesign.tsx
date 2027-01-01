import Svg, { Path } from 'react-native-svg'
import type { SvgProps } from 'react-native-svg'

import { Colors } from '@/styles'

type IconProps = Pick<SvgProps, 'width' | 'height' | 'color' | 'strokeWidth'>

function designIcon(path: string) {
  return function SSIconDesign({
    width = 24,
    height = 24,
    color = Colors.white,
    strokeWidth = 1.5
  }: IconProps) {
    return (
      <Svg width={width} height={height} viewBox="0 0 24 24" fill="none">
        <Path
          d={path}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    )
  }
}

export const SSIconTypography = designIcon(
  'M3 8V5H15V8M9 5V19M6 19H12M14 13V11H22V13M18 11V19M16 19H20'
)
export const SSIconShapes = designIcon(
  'M12 3L17 11H7ZM3 14H10V21H3ZM21 17.5A3.5 3.5 0 1 1 14 17.5A3.5 3.5 0 1 1 21 17.5Z'
)
export const SSIconComponents = designIcon(
  'M3 4H21V11H3ZM6 7.5H10M3 17.5H11M17 17.5H21M17 17.5A3 3 0 1 1 11 17.5A3 3 0 1 1 17 17.5Z'
)
export const SSIconFeatures = designIcon(
  'M12 3L22 8L12 13L2 8ZM2 12L12 17L22 12M2 16L12 21L22 16'
)
export const SSIconDashboards = designIcon(
  'M3 4H21V20H3ZM3 9H21M9 9V20M12 16L15 13L18 15'
)
