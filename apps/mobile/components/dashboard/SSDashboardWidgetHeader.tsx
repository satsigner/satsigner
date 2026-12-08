import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import SSDashboardKicker from '@/components/dashboard/SSDashboardKicker'
import SSDashboardMeta from '@/components/dashboard/SSDashboardMeta'

const ICON_OPACITY = 0.7

type SSDashboardWidgetHeaderProps = {
  label: string
  icon?: ReactNode
  trailing?: ReactNode
}

function SSDashboardWidgetHeader({
  label,
  icon,
  trailing
}: SSDashboardWidgetHeaderProps) {
  return (
    <View style={styles.row}>
      <View style={styles.title}>
        {icon && <View style={styles.icon}>{icon}</View>}
        <SSDashboardKicker>{label}</SSDashboardKicker>
      </View>
      {typeof trailing === 'string' ? (
        <SSDashboardMeta tone="faint">{trailing}</SSDashboardMeta>
      ) : (
        trailing
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  icon: {
    opacity: ICON_OPACITY
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between'
  },
  title: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: 6
  }
})

export default SSDashboardWidgetHeader
