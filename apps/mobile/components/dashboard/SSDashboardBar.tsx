import { StyleSheet, View } from 'react-native'

import SSHStack from '@/layouts/SSHStack'
import { Colors } from '@/styles'

export type DashboardBarSegment = {
  key: string
  value: number
  color?: string
}

type SSDashboardBarProps = {
  /** Single progress value between 0 and 1. Ignored if `segments` is provided. */
  progress?: number | null
  fillColor?: string
  segments?: DashboardBarSegment[]
  height?: number
}

const DEFAULT_HEIGHT = 4
const DEFAULT_SHADES = [
  Colors.white,
  Colors.gray[200],
  Colors.gray[400],
  Colors.gray[600]
] as const

function SSDashboardBar({
  progress,
  fillColor = Colors.gray[200],
  segments,
  height = DEFAULT_HEIGHT
}: SSDashboardBarProps) {
  if (segments) {
    const positive = segments.filter((segment) => segment.value > 0)
    const total = positive.reduce((sum, segment) => sum + segment.value, 0)

    if (total <= 0) {
      return <View style={[styles.track, { height }]} />
    }

    return (
      <SSHStack gap="xxs" style={[styles.segmentRow, { height }]}>
        {positive.map((segment, index) => (
          <View
            key={segment.key}
            style={[
              styles.segment,
              {
                backgroundColor:
                  segment.color ??
                  DEFAULT_SHADES[index % DEFAULT_SHADES.length],
                flex: segment.value
              }
            ]}
          />
        ))}
      </SSHStack>
    )
  }

  const clamped =
    progress === null || progress === undefined
      ? 0
      : Math.min(1, Math.max(0, progress))

  return (
    <View style={[styles.track, { height }]}>
      {clamped > 0 && (
        <View
          style={[
            styles.fill,
            {
              backgroundColor: fillColor,
              width: `${Math.round(clamped * 100)}%`
            }
          ]}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: {
    borderRadius: 1,
    height: '100%'
  },
  segment: {
    borderRadius: 1,
    height: '100%'
  },
  segmentRow: {
    alignItems: 'stretch',
    overflow: 'hidden',
    width: '100%'
  },
  track: {
    backgroundColor: Colors.gray[850],
    borderRadius: 1,
    overflow: 'hidden',
    width: '100%'
  }
})

export default SSDashboardBar
