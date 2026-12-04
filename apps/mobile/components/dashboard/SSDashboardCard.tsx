import { LinearGradient } from 'expo-linear-gradient'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { StyleProp, ViewProps, ViewStyle } from 'react-native'

import { DASHBOARD_WARNING_RGB } from '@/constants/dashboard'
import { Colors, Sizes } from '@/styles'
import type { DashboardWidgetTone } from '@/types/ui/dashboard'

type SSDashboardCardProps = {
  children: ReactNode
  onPress?: () => void
  style?: StyleProp<ViewStyle>
  tone?: DashboardWidgetTone
  accessibilityLabel?: string
}

type ToneLight = {
  background: [string, string]
  edgeRgb: string
  intensity: number
}

const DECORATION_POINTER_EVENTS: ViewProps['pointerEvents'] = 'none'

const WHITE_RGB = '255,255,255'

// Same key light as the elevated SSButton: it sits above the top-left corner,
// so the top edge peaks left of centre, the left edge outshines the right and
// the bottom edge falls into shadow.
const TOP_EDGE_FADE = 0.05
const TOP_EDGE_PEAK = 0.17
const TOP_EDGE_PEAK_LOCATION = 0.32
const LEFT_EDGE_TOP = 0.12
const LEFT_EDGE_BOTTOM = 0.02
const RIGHT_EDGE_TOP = 0.06
const RIGHT_EDGE_BOTTOM = 0.01
const BOTTOM_SHADOW = 'rgba(0,0,0,0.35)'
const INNER_WASH_PEAK = 0.03
const INNER_WASH_HEIGHT = '45%'
const PRESSED_OPACITY = 0.6

const TONE_LIGHTS: Record<DashboardWidgetTone, ToneLight> = {
  accent: {
    background: [Colors.gray[875], Colors.gray[900]],
    edgeRgb: WHITE_RGB,
    intensity: 1.35
  },
  default: {
    background: [Colors.gray[890], Colors.gray[930]],
    edgeRgb: WHITE_RGB,
    intensity: 1
  },
  elevated: {
    background: [Colors.gray[880], Colors.gray[920]],
    edgeRgb: WHITE_RGB,
    intensity: 1.2
  },
  warning: {
    background: ['#1A1311', Colors.gray[930]],
    edgeRgb: DASHBOARD_WARNING_RGB,
    intensity: 1.6
  }
}

const GRADIENT_VERTICAL_START = { x: 0, y: 0 }
const GRADIENT_VERTICAL_END = { x: 0, y: 1 }
const GRADIENT_HORIZONTAL_START = { x: 0, y: 0 }
const GRADIENT_HORIZONTAL_END = { x: 1, y: 0 }
const BACKGROUND_END = { x: 0.6, y: 1 }

function edgeColor(rgb: string, alpha: number) {
  return `rgba(${rgb},${Math.min(alpha, 1).toFixed(3)})`
}

function SSDashboardCard({
  children,
  onPress,
  style,
  tone = 'default',
  accessibilityLabel
}: SSDashboardCardProps) {
  const { background, edgeRgb, intensity } = TONE_LIGHTS[tone]
  const light = (alpha: number) => edgeColor(edgeRgb, alpha * intensity)

  const content = (
    <View style={[styles.card, style]}>
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={background}
        start={GRADIENT_VERTICAL_START}
        end={BACKGROUND_END}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={[light(INNER_WASH_PEAK), edgeColor(edgeRgb, 0)]}
        start={GRADIENT_VERTICAL_START}
        end={GRADIENT_VERTICAL_END}
        style={styles.innerWash}
      />
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={[
          light(TOP_EDGE_FADE),
          light(TOP_EDGE_PEAK),
          light(TOP_EDGE_FADE)
        ]}
        locations={[0, TOP_EDGE_PEAK_LOCATION, 1]}
        start={GRADIENT_HORIZONTAL_START}
        end={GRADIENT_HORIZONTAL_END}
        style={[styles.edge, styles.edgeTop]}
      />
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={[light(LEFT_EDGE_TOP), light(LEFT_EDGE_BOTTOM)]}
        start={GRADIENT_VERTICAL_START}
        end={GRADIENT_VERTICAL_END}
        style={[styles.edge, styles.edgeLeft]}
      />
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={[light(RIGHT_EDGE_TOP), light(RIGHT_EDGE_BOTTOM)]}
        start={GRADIENT_VERTICAL_START}
        end={GRADIENT_VERTICAL_END}
        style={[styles.edge, styles.edgeRight]}
      />
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={[Colors.transparent, BOTTOM_SHADOW, Colors.transparent]}
        start={GRADIENT_HORIZONTAL_START}
        end={GRADIENT_HORIZONTAL_END}
        style={[styles.edge, styles.edgeBottom]}
      />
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
    overflow: 'hidden',
    position: 'relative'
  },
  edge: {
    position: 'absolute'
  },
  edgeBottom: {
    bottom: 0,
    height: 1,
    left: 0,
    right: 0
  },
  edgeLeft: {
    bottom: 0,
    left: 0,
    top: 0,
    width: 1
  },
  edgeRight: {
    bottom: 0,
    right: 0,
    top: 0,
    width: 1
  },
  edgeTop: {
    height: 1,
    left: 0,
    right: 0,
    top: 0
  },
  inner: {
    flex: 1,
    padding: 14
  },
  innerWash: {
    height: INNER_WASH_HEIGHT,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  pressable: {
    flex: 1
  },
  pressed: {
    opacity: PRESSED_OPACITY
  }
})

export default SSDashboardCard
