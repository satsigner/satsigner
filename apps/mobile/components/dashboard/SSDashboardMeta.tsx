import type { ReactNode } from 'react'
import { StyleSheet } from 'react-native'

import SSText from '@/components/SSText'
import {
  DASHBOARD_ATTENTION_COLOR,
  DASHBOARD_TEXT_FAINT,
  DASHBOARD_TEXT_MUTED,
  DASHBOARD_TEXT_SECONDARY
} from '@/constants/dashboard'

type DashboardMetaTone = 'secondary' | 'muted' | 'faint' | 'attention'

type SSDashboardMetaProps = {
  children: ReactNode
  tone?: DashboardMetaTone
  mono?: boolean
  numberOfLines?: number
}

function SSDashboardMeta({
  children,
  tone = 'muted',
  mono = false,
  numberOfLines
}: SSDashboardMetaProps) {
  return (
    <SSText
      numberOfLines={numberOfLines}
      size={tone === 'faint' ? 'xxs' : 'xs'}
      type={mono ? 'mono' : 'sans-serif'}
      weight={tone === 'attention' ? 'medium' : 'regular'}
      style={styles[tone]}
    >
      {children}
    </SSText>
  )
}

const styles = StyleSheet.create({
  attention: {
    color: DASHBOARD_ATTENTION_COLOR
  },
  faint: {
    color: DASHBOARD_TEXT_FAINT
  },
  muted: {
    color: DASHBOARD_TEXT_MUTED
  },
  secondary: {
    color: DASHBOARD_TEXT_SECONDARY
  }
})

export default SSDashboardMeta
