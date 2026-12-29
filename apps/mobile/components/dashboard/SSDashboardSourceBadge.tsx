import { StyleSheet, View } from 'react-native'

import SSDashboardMeta from '@/components/dashboard/SSDashboardMeta'
import {
  DASHBOARD_CHIP_RADIUS,
  DASHBOARD_HAIRLINE_STRONG,
  DASHBOARD_LIVE_DOT_COLOR
} from '@/constants/dashboard'
import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { ConverterPriceChartSource } from '@/types/ui/dashboard'

const DOT_COLORS: Record<ConverterPriceChartSource, string> = {
  local: Colors.gray[200],
  none: Colors.gray[600],
  remote: DASHBOARD_LIVE_DOT_COLOR
}

type SSDashboardSourceBadgeProps = {
  source: ConverterPriceChartSource
  label: string
}

function SSDashboardSourceBadge({
  source,
  label
}: SSDashboardSourceBadgeProps) {
  const displayLabel =
    source === 'none'
      ? t('dashboard.converter.sourceMissing')
      : label || t('dashboard.converter.sourceLocal')

  return (
    <SSHStack gap="xs" style={styles.badge}>
      <View style={[styles.dot, { backgroundColor: DOT_COLORS[source] }]} />
      <SSDashboardMeta tone="faint">{displayLabel}</SSDashboardMeta>
    </SSHStack>
  )
}

const styles = StyleSheet.create({
  badge: {
    borderColor: DASHBOARD_HAIRLINE_STRONG,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1
  },
  dot: {
    borderRadius: 3,
    height: 5,
    width: 5
  }
})

export default SSDashboardSourceBadge
