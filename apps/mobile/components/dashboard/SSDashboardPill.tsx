import { Pressable, StyleSheet } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import SSText from '@/components/SSText'
import type { SSTextProps } from '@/components/SSText'
import {
  DASHBOARD_CHIP_RADIUS,
  DASHBOARD_HAIRLINE,
  DASHBOARD_HAIRLINE_STRONG,
  DASHBOARD_TEXT_FAINT,
  DASHBOARD_TEXT_PRIMARY
} from '@/constants/dashboard'

const PRESSED_OPACITY = 0.6

type SSDashboardPillProps = {
  label: string
  onPress: () => void
  selected: boolean
  size?: SSTextProps['size']
  style?: StyleProp<ViewStyle>
}

function SSDashboardPill({
  label,
  onPress,
  selected,
  size = 'xxs',
  style
}: SSDashboardPillProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        selected && styles.selected,
        pressed && styles.pressed,
        style
      ]}
    >
      <SSText
        size={size}
        style={selected ? styles.textSelected : styles.text}
        type="mono"
        weight={selected ? 'medium' : 'regular'}
      >
        {label}
      </SSText>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  pill: {
    alignItems: 'center',
    borderColor: DASHBOARD_HAIRLINE,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    justifyContent: 'center',
    paddingVertical: 4
  },
  pressed: {
    opacity: PRESSED_OPACITY
  },
  selected: {
    backgroundColor: DASHBOARD_HAIRLINE_STRONG,
    borderColor: DASHBOARD_HAIRLINE_STRONG
  },
  text: {
    color: DASHBOARD_TEXT_FAINT
  },
  textSelected: {
    color: DASHBOARD_TEXT_PRIMARY
  }
})

export default SSDashboardPill
