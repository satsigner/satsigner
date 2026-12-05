import { StyleSheet, View } from 'react-native'

import SSDashboardAmount from '@/components/dashboard/SSDashboardAmount'
import SSDashboardKicker from '@/components/dashboard/SSDashboardKicker'
import SSDashboardMeta from '@/components/dashboard/SSDashboardMeta'
import type { SplitAmount } from '@/utils/dashboardData'

type SSDashboardStatProps = {
  amount: SplitAmount
  label: string
  caption?: string
  attention?: boolean
}

function SSDashboardStat({
  amount,
  label,
  caption,
  attention = false
}: SSDashboardStatProps) {
  return (
    <View style={styles.container}>
      <SSDashboardAmount amount={amount} attention={attention} variant="stat" />
      <View style={styles.footer}>
        <SSDashboardKicker>{label}</SSDashboardKicker>
        {caption && <SSDashboardMeta tone="faint">{caption}</SSDashboardMeta>}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    gap: 16,
    justifyContent: 'space-between'
  },
  footer: {
    gap: 2
  }
})

export default SSDashboardStat
