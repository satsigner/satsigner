import { StyleSheet } from 'react-native'

import SSText from '@/components/SSText'
import {
  DASHBOARD_AMOUNT_TRACKING,
  DASHBOARD_ATTENTION_COLOR,
  DASHBOARD_TEXT_PRIMARY,
  DASHBOARD_TEXT_SECONDARY,
  DASHBOARD_UNIT_COLOR
} from '@/constants/dashboard'
import { getDigitLineHeight } from '@/styles/sizes'
import type { TextFontSize, TextFontWeight } from '@/styles/sizes'
import type { SplitAmount } from '@/utils/dashboardData'

type DashboardAmountVariant =
  | 'stat'
  | 'hero'
  | 'primary'
  | 'secondary'
  | 'compact'

type VariantType = {
  valueSize: TextFontSize
  unitSize: TextFontSize
  weight: TextFontWeight
  color: string
}

const VARIANTS: Record<DashboardAmountVariant, VariantType> = {
  compact: {
    color: DASHBOARD_TEXT_PRIMARY,
    unitSize: 'xxs',
    valueSize: 'sm',
    weight: 'regular'
  },
  hero: {
    color: DASHBOARD_TEXT_PRIMARY,
    unitSize: 'md',
    valueSize: '4xl',
    weight: 'light'
  },
  primary: {
    color: DASHBOARD_TEXT_PRIMARY,
    unitSize: 'xs',
    valueSize: '2xl',
    weight: 'light'
  },
  secondary: {
    color: DASHBOARD_TEXT_SECONDARY,
    unitSize: 'xs',
    valueSize: 'md',
    weight: 'regular'
  },
  stat: {
    color: DASHBOARD_TEXT_PRIMARY,
    unitSize: 'sm',
    valueSize: '5xl',
    weight: 'ultralight'
  }
}

type SSDashboardAmountProps = {
  amount: SplitAmount
  variant?: DashboardAmountVariant
  attention?: boolean
}

function SSDashboardAmount({
  amount,
  variant = 'primary',
  attention = false
}: SSDashboardAmountProps) {
  const { color, unitSize, valueSize, weight } = VARIANTS[variant]
  const valueStyle = {
    color: attention ? DASHBOARD_ATTENTION_COLOR : color,
    lineHeight: getDigitLineHeight(valueSize)
  }

  return (
    <SSText
      adjustsFontSizeToFit
      numberOfLines={1}
      size={valueSize}
      weight={attention ? 'regular' : weight}
      style={[styles.value, valueStyle]}
    >
      {amount.value}
      {amount.unit !== '' && (
        <SSText size={unitSize} style={styles.unit}>
          {` ${amount.unit}`}
        </SSText>
      )}
    </SSText>
  )
}

const styles = StyleSheet.create({
  unit: {
    color: DASHBOARD_UNIT_COLOR,
    letterSpacing: 0
  },
  value: {
    letterSpacing: DASHBOARD_AMOUNT_TRACKING
  }
})

export default SSDashboardAmount
