import Svg, { Path } from 'react-native-svg'
import type { SvgProps } from 'react-native-svg'

type IconProps = Pick<SvgProps, 'width' | 'height' | 'color'> & {
  filled?: boolean
}

const VIEW = 24

export default function SSIconHome({
  width = 15,
  height = 15,
  color = '#A6A6A6',
  filled = false
}: IconProps) {
  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      fill="none"
    >
      <Path
        d="M4 11L12 4L20 11V20H14.5V14.5H9.5V20H4V11Z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeLinejoin="round"
        strokeWidth={1.2}
      />
    </Svg>
  )
}
