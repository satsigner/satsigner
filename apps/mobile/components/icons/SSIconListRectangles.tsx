import Svg, { Rect } from 'react-native-svg'
import type { SvgProps } from 'react-native-svg'

type IconProps = Pick<SvgProps, 'width' | 'height' | 'stroke'>

const VIEW = 24

export default function SSIconListRectangles({
  width,
  height,
  stroke = '#828282'
}: IconProps) {
  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      fill="none"
    >
      <Rect
        x={4}
        y={4.5}
        width={16}
        height={3.5}
        rx={1}
        stroke={stroke}
        strokeWidth={1}
      />
      <Rect
        x={4}
        y={10.25}
        width={16}
        height={3.5}
        rx={1}
        stroke={stroke}
        strokeWidth={1}
      />
      <Rect
        x={4}
        y={16}
        width={16}
        height={3.5}
        rx={1}
        stroke={stroke}
        strokeWidth={1}
      />
    </Svg>
  )
}
