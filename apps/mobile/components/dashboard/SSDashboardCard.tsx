import { LinearGradient } from 'expo-linear-gradient'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { StyleProp, ViewProps, ViewStyle } from 'react-native'

import SSOutlineGlassBorders from '@/components/SSOutlineGlassBorders'
import { Colors } from '@/styles'
import type { DashboardWidgetTone } from '@/types/ui/dashboard'

type SSDashboardCardProps = {
  children: ReactNode
  onPress?: () => void
  style?: StyleProp<ViewStyle>
  tone?: DashboardWidgetTone
  accessibilityLabel?: string
}

const DECORATION_POINTER_EVENTS: ViewProps['pointerEvents'] = 'none'

const TONE_BACKGROUNDS: Record<DashboardWidgetTone, [string, string]> = {
  accent: ['#191919', '#111111'],
  default: [Colors.gray[900], Colors.gray[930]],
  elevated: ['#1B1B1B', '#101010'],
  warning: ['#221814', '#130E0C']
}

const TONE_TOP_GLOW: Record<DashboardWidgetTone, [string, string, string]> = {
  accent: [
    'rgba(255,255,255,0.04)',
    'rgba(255,255,255,0.16)',
    'rgba(255,255,255,0.04)'
  ],
  default: [
    'rgba(255,255,255,0.02)',
    'rgba(255,255,255,0.07)',
    'rgba(255,255,255,0.02)'
  ],
  elevated: [
    'rgba(255,255,255,0.05)',
    'rgba(255,255,255,0.14)',
    'rgba(255,255,255,0.05)'
  ],
  warning: [
    'rgba(230,115,65,0.06)',
    'rgba(230,115,65,0.28)',
    'rgba(230,115,65,0.06)'
  ]
}

const GRADIENT_START = { x: 0, y: 0 }
const GRADIENT_END = { x: 0.9, y: 1 }
const GLOW_START = { x: 0, y: 0 }
const GLOW_END = { x: 1, y: 0 }

function SSDashboardCard({
  children,
  onPress,
  style,
  tone = 'default',
  accessibilityLabel
}: SSDashboardCardProps) {
  const content = (
    <View style={[styles.card, style]}>
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={TONE_BACKGROUNDS[tone]}
        start={GRADIENT_START}
        end={GRADIENT_END}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        pointerEvents={DECORATION_POINTER_EVENTS}
        colors={TONE_TOP_GLOW[tone]}
        start={GLOW_START}
        end={GLOW_END}
        style={styles.topSheen}
      />
      <SSOutlineGlassBorders />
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
    borderRadius: 6,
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
    opacity: 0.78
  },
  topSheen: {
    height: 2,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  }
})

export default SSDashboardCard
