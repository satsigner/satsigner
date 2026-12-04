import { StyleSheet } from 'react-native'

import SSText from '@/components/SSText'
import {
  DASHBOARD_ATTENTION_COLOR,
  DASHBOARD_TEXT_MUTED,
  DASHBOARD_TEXT_SECONDARY,
  DASHBOARD_UNIT_COLOR
} from '@/constants/dashboard'
import { splitAroundAmountSlot } from '@/utils/dashboardData'
import type { SplitAmount } from '@/utils/dashboardData'

type SSDashboardAmountSentenceProps = {
  // A translated string where AMOUNT_SLOT stands in for the amount.
  template: string
  amount: SplitAmount
  attention?: boolean
}

function SSDashboardAmountSentence({
  template,
  amount,
  attention = false
}: SSDashboardAmountSentenceProps) {
  const { before, after } = splitAroundAmountSlot(template)

  return (
    <SSText
      size="xs"
      weight={attention ? 'medium' : 'regular'}
      style={attention ? styles.attention : styles.sentence}
    >
      {before}
      <SSText
        size="xs"
        weight={attention ? 'medium' : 'regular'}
        style={attention ? styles.attention : styles.value}
      >
        {amount.value}
      </SSText>
      {amount.unit !== '' && (
        <SSText size="xs" style={styles.unit}>
          {` ${amount.unit}`}
        </SSText>
      )}
      {after}
    </SSText>
  )
}

const styles = StyleSheet.create({
  attention: {
    color: DASHBOARD_ATTENTION_COLOR
  },
  sentence: {
    color: DASHBOARD_TEXT_MUTED
  },
  unit: {
    color: DASHBOARD_UNIT_COLOR
  },
  value: {
    color: DASHBOARD_TEXT_SECONDARY
  }
})

export default SSDashboardAmountSentence
