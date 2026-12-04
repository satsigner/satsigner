import { StyleSheet } from 'react-native'

import SSText from '@/components/SSText'
import {
  DASHBOARD_KICKER_COLOR,
  DASHBOARD_KICKER_TRACKING
} from '@/constants/dashboard'

type SSDashboardKickerProps = {
  children: string
}

function SSDashboardKicker({ children }: SSDashboardKickerProps) {
  return (
    <SSText uppercase size="xxs" numberOfLines={1} style={styles.kicker}>
      {children}
    </SSText>
  )
}

const styles = StyleSheet.create({
  kicker: {
    color: DASHBOARD_KICKER_COLOR,
    letterSpacing: DASHBOARD_KICKER_TRACKING
  }
})

export default SSDashboardKicker
