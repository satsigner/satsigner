import type { Href } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import SSDashboardCard from '@/components/dashboard/SSDashboardCard'
import SSDashboardGrid from '@/components/dashboard/SSDashboardGrid'
import {
  SSIconBlock,
  SSIconBubbles,
  SSIconChain,
  SSIconChainTip,
  SSIconDifficult,
  SSIconHalving,
  SSIconMempool,
  SSIconNetwork,
  SSIconServer,
  SSIconTransaction
} from '@/components/icons'
import SSText from '@/components/SSText'
import {
  DASHBOARD_CHIP_FILL,
  DASHBOARD_CHIP_RADIUS,
  DASHBOARD_HAIRLINE,
  DASHBOARD_HAIRLINE_STRONG,
  DASHBOARD_LIVE_DOT_COLOR,
  DASHBOARD_WARNING_ACCENT
} from '@/constants/dashboard'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { ExplorerDashboardData } from '@/types/ui/dashboard'
import { buildExplorerDashboardWidgets } from '@/utils/dashboardData'
import type { ExplorerWidgetDescriptor } from '@/utils/dashboardData'
import { planDashboardLayout } from '@/utils/dashboardLayout'

const WIDGET_ICON_SIZE = 14
const PROGRESS_SEGMENTS = 20

type SSExplorerDashboardProps = {
  data: ExplorerDashboardData
  layoutKey?: string
  onNavigate?: (route: Href) => void
}

type QuickLookupKey = 'block' | 'transaction' | 'address' | 'chain' | 'network'

const QUICK_LOOKUP_ITEMS: { key: QuickLookupKey; route: Href }[] = [
  { key: 'block', route: '/explorer/block' },
  { key: 'transaction', route: '/explorer/transaction' },
  { key: 'address', route: '/explorer/address' },
  { key: 'chain', route: '/explorer/chain' },
  { key: 'network', route: '/explorer/network' }
]

function renderLookupIcon(key: QuickLookupKey) {
  if (key === 'block') {
    return <SSIconBlock width={12} height={12} />
  }
  if (key === 'transaction') {
    return <SSIconTransaction width={12} height={12} />
  }
  if (key === 'address') {
    return <SSIconBubbles width={12} height={12} />
  }
  if (key === 'chain') {
    return <SSIconChain width={12} height={12} />
  }
  return <SSIconNetwork width={12} height={12} />
}

function getLookupLabel(key: QuickLookupKey) {
  if (key === 'block') {
    return t('navigation.item.block')
  }
  if (key === 'transaction') {
    return t('navigation.item.transaction')
  }
  if (key === 'address') {
    return t('navigation.item.address')
  }
  if (key === 'chain') {
    return t('navigation.item.chain')
  }
  return t('navigation.item.network')
}

function SSExplorerDashboard({
  data,
  layoutKey = 'explorer-live',
  onNavigate
}: SSExplorerDashboardProps) {
  const widgets = buildExplorerDashboardWidgets(data)
  const bands = planDashboardLayout(widgets)

  function openRoute(route?: Href) {
    if (route && onNavigate) {
      onNavigate(route)
    }
  }

  function renderWidget(widget: ExplorerWidgetDescriptor) {
    const onPress = widget.route ? () => openRoute(widget.route) : undefined

    if (widget.kind === 'chaintip') {
      return (
        <SSDashboardCard
          onPress={onPress}
          tone={widget.tone}
          style={styles.fillHeight}
        >
          <SSVStack gap="sm" style={styles.spaceBetween}>
            <SSVStack gap="xs">
              <SSHStack justifyBetween style={styles.headerRow}>
                <SSHStack gap="xs" style={styles.inlineRow}>
                  <SSIconChainTip
                    width={WIDGET_ICON_SIZE}
                    height={WIDGET_ICON_SIZE}
                  />
                  <SSText
                    uppercase
                    size="xxs"
                    color="muted"
                    style={styles.kicker}
                  >
                    {t('navigation.item.chaintip')}
                  </SSText>
                </SSHStack>
                {data.network !== 'bitcoin' && (
                  <View style={styles.networkBadge}>
                    <SSText uppercase size="xxs" color="muted">
                      {data.network}
                    </SSText>
                  </View>
                )}
              </SSHStack>
              <SSText
                size="3xl"
                weight="light"
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {data.blockHeight !== null
                  ? data.blockHeight.toLocaleString('en-US')
                  : '—'}
              </SSText>
            </SSVStack>

            <SSVStack gap="xs">
              {data.blockHashShort && (
                <SSText size="xs" color="muted" numberOfLines={1}>
                  {data.blockHashShort}
                </SSText>
              )}
              <SSText size="xs" color="muted">
                {data.minutesSinceBlock !== null
                  ? t('dashboard.explorer.minutesAgo', {
                      minutes: data.minutesSinceBlock
                    })
                  : t('dashboard.explorer.awaitingBlock')}
              </SSText>
            </SSVStack>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'feeFast') {
      const high = (data.fees.fast ?? 0) >= 40
      return (
        <SSDashboardCard
          onPress={onPress}
          tone={widget.tone}
          style={styles.fillHeight}
        >
          <SSVStack gap="xs" style={styles.spaceBetween}>
            <SSText
              size="2xl"
              weight="light"
              style={high ? styles.warningText : undefined}
            >
              {data.fees.fast !== null ? `${data.fees.fast}` : '—'}
            </SSText>
            <SSVStack gap="none">
              <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
                {t('dashboard.explorer.nextBlock')}
              </SSText>
              <SSText size="xxs" color="muted">
                {t('dashboard.explorer.satPerVb')}
              </SSText>
            </SSVStack>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'feeEconomy') {
      return (
        <SSDashboardCard
          onPress={onPress}
          tone={widget.tone}
          style={styles.fillHeight}
        >
          <SSVStack gap="xs" style={styles.spaceBetween}>
            <SSText size="2xl" weight="light">
              {data.fees.economy !== null ? `${data.fees.economy}` : '—'}
            </SSText>
            <SSVStack gap="none">
              <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
                {t('dashboard.explorer.economyFee')}
              </SSText>
              <SSText size="xxs" color="muted">
                {t('dashboard.explorer.satPerVb')}
              </SSText>
            </SSVStack>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'mempool') {
      const filledSegments = Math.round(
        Math.min(1, Math.max(0, data.mempool.fillRatio)) * PROGRESS_SEGMENTS
      )
      const percent = Math.round(data.mempool.fillRatio * 100)
      const isCongested = data.mempool.fillRatio >= 0.8

      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="sm">
            <SSHStack justifyBetween style={styles.headerRow}>
              <SSHStack gap="xs" style={styles.inlineRow}>
                <SSIconMempool
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
                <SSText
                  uppercase
                  size="xxs"
                  color="muted"
                  style={styles.kicker}
                >
                  {t('dashboard.explorer.mempoolPressure')}
                </SSText>
              </SSHStack>
              <SSText
                size="xs"
                style={isCongested ? styles.warningText : undefined}
              >
                {percent}%
              </SSText>
            </SSHStack>

            <View style={styles.segmentTrack}>
              {Array.from({ length: PROGRESS_SEGMENTS }).map((_, index) => (
                <View
                  key={index}
                  style={[
                    styles.segment,
                    index < filledSegments &&
                      (isCongested
                        ? styles.segmentWarning
                        : styles.segmentActive)
                  ]}
                />
              ))}
            </View>

            <SSHStack justifyBetween style={styles.headerRow}>
              <SSText size="xs" color="muted">
                {data.mempool.txCount !== null
                  ? t('dashboard.explorer.unconfirmedTxs', {
                      txCount: data.mempool.txCount.toLocaleString('en-US')
                    })
                  : t('dashboard.explorer.mempoolPending')}
              </SSText>
              {data.mempool.vsizeMb !== null && (
                <SSText size="xs" color="muted">
                  {data.mempool.vsizeMb} vMB
                </SSText>
              )}
            </SSHStack>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'difficulty') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="xs">
            <SSHStack gap="xs" style={styles.inlineRow}>
              <SSIconDifficult
                width={WIDGET_ICON_SIZE}
                height={WIDGET_ICON_SIZE}
              />
              <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
                {t('navigation.item.difficulty')}
              </SSText>
            </SSHStack>
            <SSText size="xl" weight="light">
              {data.difficulty.progressPercent}%
            </SSText>
            <SSText size="xs" color="muted">
              {data.difficulty.remainingBlocks !== null
                ? t('dashboard.explorer.blocksLeft', {
                    blocks:
                      data.difficulty.remainingBlocks.toLocaleString('en-US')
                  })
                : '—'}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'halving') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="xs">
            <SSHStack gap="xs" style={styles.inlineRow}>
              <SSIconHalving
                width={WIDGET_ICON_SIZE}
                height={WIDGET_ICON_SIZE}
              />
              <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
                {t('navigation.item.halving')}
              </SSText>
            </SSHStack>
            <SSText
              size="xl"
              weight="light"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {data.halving.remainingBlocks !== null
                ? data.halving.remainingBlocks.toLocaleString('en-US')
                : '—'}
            </SSText>
            <SSText size="xs" color="muted">
              {data.halving.estimatedDays !== null
                ? t('dashboard.explorer.estimatedDays', {
                    days: data.halving.estimatedDays.toLocaleString('en-US')
                  })
                : '—'}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'nodeStatus') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="xs">
            <SSHStack justifyBetween style={styles.headerRow}>
              <SSHStack gap="xs" style={styles.inlineRow}>
                <SSIconServer
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
                <SSText
                  uppercase
                  size="xxs"
                  color="muted"
                  style={styles.kicker}
                >
                  {t('navigation.item.node')}
                </SSText>
              </SSHStack>
              <View
                style={[
                  styles.statusDot,
                  data.connected ? styles.statusDotLive : styles.statusDotWarn
                ]}
              />
            </SSHStack>
            <SSText size="md" weight="light" numberOfLines={1}>
              {data.serverName || data.backend.toUpperCase()}
            </SSText>
            <SSText size="xs" color="muted" numberOfLines={1}>
              {data.connected
                ? data.backend.toUpperCase()
                : t('dashboard.explorer.disconnectedHint')}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    return (
      <SSDashboardCard tone={widget.tone}>
        <SSVStack gap="sm">
          <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
            {t('dashboard.explorer.quickLookup')}
          </SSText>
          <View style={styles.chipWrap}>
            {QUICK_LOOKUP_ITEMS.map((item) => (
              <Pressable
                key={item.key}
                onPress={() => openRoute(item.route)}
                style={({ pressed }) => [
                  styles.lookupChip,
                  pressed && styles.chipPressed
                ]}
              >
                {renderLookupIcon(item.key)}
                <SSText size="xxs" uppercase>
                  {getLookupLabel(item.key)}
                </SSText>
              </Pressable>
            ))}
          </View>
        </SSVStack>
      </SSDashboardCard>
    )
  }

  return (
    <SSDashboardGrid
      bands={bands}
      layoutKey={layoutKey}
      renderWidget={renderWidget}
    />
  )
}

const styles = StyleSheet.create({
  chipPressed: {
    opacity: 0.7
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  fillHeight: {
    flex: 1
  },
  headerRow: {
    alignItems: 'center'
  },
  inlineRow: {
    alignItems: 'center'
  },
  kicker: {
    letterSpacing: 1
  },
  lookupChip: {
    alignItems: 'center',
    backgroundColor: DASHBOARD_CHIP_FILL,
    borderColor: DASHBOARD_HAIRLINE,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5
  },
  networkBadge: {
    borderColor: DASHBOARD_HAIRLINE_STRONG,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1
  },
  segment: {
    backgroundColor: Colors.gray[850],
    borderRadius: 1,
    flex: 1,
    height: 8
  },
  segmentActive: {
    backgroundColor: Colors.gray[200]
  },
  segmentTrack: {
    flexDirection: 'row',
    gap: 2,
    width: '100%'
  },
  segmentWarning: {
    backgroundColor: DASHBOARD_WARNING_ACCENT
  },
  spaceBetween: {
    flex: 1,
    justifyContent: 'space-between'
  },
  statusDot: {
    borderRadius: 4,
    height: 7,
    width: 7
  },
  statusDotLive: {
    backgroundColor: DASHBOARD_LIVE_DOT_COLOR
  },
  statusDotWarn: {
    backgroundColor: DASHBOARD_WARNING_ACCENT
  },
  warningText: {
    color: DASHBOARD_WARNING_ACCENT
  }
})

export default SSExplorerDashboard
