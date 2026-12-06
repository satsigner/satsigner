import { LinearGradient } from 'expo-linear-gradient'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { StyleProp, ViewProps, ViewStyle } from 'react-native'

import SSDashboardLitEdges from '@/components/dashboard/SSDashboardLitEdges'
import { DASHBOARD_CHIP_RADIUS } from '@/constants/dashboard'
import { useDashboardLightFrame } from '@/hooks/useDashboardLight'
import { Colors } from '@/styles'
import { getFieldGradientSpan } from '@/utils/dashboardLight'

type SSDashboardChipProps = {
  children: ReactNode
  onPress?: () => void
  selected?: boolean
  // A solid white chip for the primary action, still lit from the field.
  solid?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
}

const DECORATION_POINTER_EVENTS: ViewProps['pointerEvents'] = 'none'

const FILL_PEAK = 0.05
const FILL_TAIL = 0.012
const SELECTED_FILL_PEAK = 0.16
const SELECTED_FILL_TAIL = 0.06
const EDGE_INTENSITY = 0.85
const SELECTED_EDGE_INTENSITY = 1.8
const PRESSED_OPACITY = 0.6
const SOLID_FILL: [string, string] = [Colors.white, Colors.gray[75]]

function whiteAlpha(alpha: number) {
  return `rgba(255,255,255,${alpha.toFixed(3)})`
}

function getFillColors(selected: boolean, solid: boolean): [string, string] {
  if (solid) {
    return SOLID_FILL
  }
  if (selected) {
    return [whiteAlpha(SELECTED_FILL_PEAK), whiteAlpha(SELECTED_FILL_TAIL)]
  }
  return [whiteAlpha(FILL_PEAK), whiteAlpha(FILL_TAIL)]
}

function SSDashboardChip({
  children,
  onPress,
  selected = false,
  solid = false,
  style,
  accessibilityLabel
}: SSDashboardChipProps) {
  const { field, frame, onLayout, ref } = useDashboardLightFrame()
  const diagonal = getFieldGradientSpan('diagonal', frame, field)

  const surface = (
    <View ref={ref} onLayout={onLayout} style={[styles.chip, style]}>
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={getFillColors(selected, solid)}
        start={diagonal.start}
        end={diagonal.end}
        style={StyleSheet.absoluteFill}
      />
      <SSDashboardLitEdges
        field={field}
        frame={frame}
        intensity={selected ? SELECTED_EDGE_INTENSITY : EDGE_INTENSITY}
      />
      {children}
    </View>
  )

  if (!onPress) {
    return surface
  }

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {surface}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  chip: {
    alignItems: 'center',
    borderRadius: DASHBOARD_CHIP_RADIUS,
    flexDirection: 'row',
    gap: 6,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  pressed: {
    opacity: PRESSED_OPACITY
  }
})

export default SSDashboardChip
