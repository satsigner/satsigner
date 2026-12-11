import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import SSDashboardChip from '@/components/dashboard/SSDashboardChip'
import SSDashboardKicker from '@/components/dashboard/SSDashboardKicker'
import SSText from '@/components/SSText'
import { DASHBOARD_TEXT_SECONDARY } from '@/constants/dashboard'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { Colors } from '@/styles'

export type DashboardQuickActionItem = {
  id: string
  label: string
  icon: (color: string, size: number) => ReactNode
  onPress: () => void
}

type SSDashboardQuickActionsProps = {
  title: string
  actions: DashboardQuickActionItem[]
}

const ACTION_ICON_SIZE = 18
const ACTION_TILE_HEIGHT = 72
const ACTION_TILE_RADIUS = 8

function SSDashboardQuickActions({
  title,
  actions
}: SSDashboardQuickActionsProps) {
  return (
    <SSVStack gap="sm" widthFull style={styles.section}>
      <SSDashboardKicker>{title}</SSDashboardKicker>
      <SSHStack gap="sm" style={styles.row}>
        {actions.map((action) => (
          <View key={action.id} style={styles.slot}>
            <SSDashboardChip
              accessibilityLabel={action.label}
              onPress={action.onPress}
              style={styles.tile}
            >
              <View style={styles.iconBox}>
                {action.icon(Colors.white, ACTION_ICON_SIZE)}
              </View>
              <SSText
                numberOfLines={1}
                size="xs"
                weight="regular"
                style={styles.label}
              >
                {action.label}
              </SSText>
            </SSDashboardChip>
          </View>
        ))}
      </SSHStack>
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  iconBox: {
    alignItems: 'center',
    height: ACTION_ICON_SIZE + 4,
    justifyContent: 'center'
  },
  label: {
    color: DASHBOARD_TEXT_SECONDARY
  },
  row: {
    width: '100%'
  },
  section: {
    paddingTop: 4
  },
  slot: {
    flex: 1
  },
  tile: {
    alignItems: 'center',
    borderRadius: ACTION_TILE_RADIUS,
    flexDirection: 'column',
    gap: 8,
    height: ACTION_TILE_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 10
  }
})

export default SSDashboardQuickActions
