import { LinearGradient } from 'expo-linear-gradient'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { StyleProp, ViewProps, ViewStyle } from 'react-native'

import SSDashboardLitEdges from '@/components/dashboard/SSDashboardLitEdges'
import { useDashboardLightFrame } from '@/hooks/useDashboardLight'
import { Colors, Sizes } from '@/styles'
import type { DashboardWidgetTone } from '@/types/ui/dashboard'
import { getFieldGradientSpan } from '@/utils/dashboardLight'

type SSDashboardCardProps = {
  children: ReactNode
  onPress?: () => void
  style?: StyleProp<ViewStyle>
  tone?: DashboardWidgetTone
  accessibilityLabel?: string
}

const DECORATION_POINTER_EVENTS: ViewProps['pointerEvents'] = 'none'

// One background runs across the whole grid, light at the top-left and
// falling off to the bottom-right, so every card is a window onto it.
const FIELD_BACKGROUND: [string, string, string] = [
  Colors.gray[860],
  Colors.gray[900],
  Colors.gray[930]
]
const FIELD_BACKGROUND_LOCATIONS: [number, number, number] = [0, 0.45, 1]
const WASH_PEAK = 0.035
const WASH_LOCATIONS: [number, number] = [0, 0.6]
const PRESSED_OPACITY = 0.6

const TONE_INTENSITY: Record<DashboardWidgetTone, number> = {
  accent: 1.35,
  default: 1,
  elevated: 1.2,
  warning: 1.9
}

function whiteAlpha(alpha: number) {
  return `rgba(255,255,255,${Math.min(alpha, 1).toFixed(3)})`
}

function SSDashboardCard({
  children,
  onPress,
  style,
  tone = 'default',
  accessibilityLabel
}: SSDashboardCardProps) {
  const { field, frame, onLayout, ref } = useDashboardLightFrame()
  const intensity = TONE_INTENSITY[tone]
  const diagonal = getFieldGradientSpan('diagonal', frame, field)

  const content = (
    <View ref={ref} onLayout={onLayout} style={[styles.card, style]}>
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={FIELD_BACKGROUND}
        locations={FIELD_BACKGROUND_LOCATIONS}
        start={diagonal.start}
        end={diagonal.end}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={[whiteAlpha(WASH_PEAK * intensity), whiteAlpha(0)]}
        locations={WASH_LOCATIONS}
        start={diagonal.start}
        end={diagonal.end}
        style={StyleSheet.absoluteFill}
      />
      <SSDashboardLitEdges field={field} frame={frame} intensity={intensity} />
      <View style={styles.inner}>{children}</View>
    </View>
  )

  if (!onPress) {
    return content
  }

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.pressable, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.gray[925],
    borderRadius: Sizes.button.borderRadius,
    flex: 1,
    overflow: 'hidden',
    position: 'relative'
  },
  inner: {
    flex: 1,
    padding: 14
  },
  pressable: {
    flex: 1
  },
  pressed: {
    opacity: PRESSED_OPACITY
  }
})

export default SSDashboardCard
