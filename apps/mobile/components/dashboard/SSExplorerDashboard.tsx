import type { Href } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import SSDashboardAmount from '@/components/dashboard/SSDashboardAmount'
import SSDashboardAmountSentence from '@/components/dashboard/SSDashboardAmountSentence'
import SSDashboardCard from '@/components/dashboard/SSDashboardCard'
import SSDashboardGrid from '@/components/dashboard/SSDashboardGrid'
import SSDashboardMeta from '@/components/dashboard/SSDashboardMeta'
import SSDashboardStat from '@/components/dashboard/SSDashboardStat'
import SSDashboardWidgetHeader from '@/components/dashboard/SSDashboardWidgetHeader'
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
  DASHBOARD_ATTENTION_COLOR,
  DASHBOARD_CHIP_FILL,
  DASHBOARD_CHIP_RADIUS,
  DASHBOARD_HAIRLINE,
  DASHBOARD_HAIRLINE_STRONG,
  DASHBOARD_LIVE_DOT_COLOR,
  DASHBOARD_TEXT_PRIMARY
} from '@/constants/dashboard'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { ExplorerDashboardData } from '@/types/ui/dashboard'
import {
  AMOUNT_SLOT,
  buildExplorerDashboardWidgets,
  EMPTY_VALUE,
  plainAmount
} from '@/utils/dashboardData'
import type { ExplorerWidgetDescriptor } from '@/utils/dashboardData'
import { planDashboardLayout } from '@/utils/dashboardLayout'

const WIDGET_ICON_SIZE = 14
const PROGRESS_SEGMENTS = 20
const HIGH_FEE_RATE = 40
const CONGESTED_RATIO = 0.8
const CHIP_PRESSED_OPACITY = 0.7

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
          <View style={styles.spaceBetween}>
            <View style={styles.stack}>
              <SSDashboardWidgetHeader
                icon={
                  <SSIconChainTip
                    width={WIDGET_ICON_SIZE}
                    height={WIDGET_ICON_SIZE}
                  />
                }
                label={t('navigation.item.chaintip')}
                trailing={
                  data.network !== 'bitcoin' && (
                    <View style={styles.networkBadge}>
                      <SSDashboardMeta tone="faint">
                        {data.network.toUpperCase()}
                      </SSDashboardMeta>
                    </View>
                  )
                }
              />
              <SSDashboardAmount
                amount={plainAmount(data.blockHeight ?? EMPTY_VALUE)}
                variant="hero"
              />
            </View>
            <View style={styles.details}>
              <SSDashboardMeta tone="secondary">
                {data.minutesSinceBlock !== null
                  ? t('dashboard.explorer.minutesAgo', {
                      minutes: data.minutesSinceBlock
                    })
                  : t('dashboard.explorer.awaitingBlock')}
              </SSDashboardMeta>
              {data.blockHashShort && (
                <SSDashboardMeta mono tone="faint" numberOfLines={1}>
                  {data.blockHashShort}
                </SSDashboardMeta>
              )}
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'feeFast' || widget.kind === 'feeEconomy') {
      const isFast = widget.kind === 'feeFast'
      const rate = isFast ? data.fees.fast : data.fees.economy
      return (
        <SSDashboardCard
          onPress={onPress}
          tone={widget.tone}
          style={styles.fillHeight}
        >
          <SSDashboardStat
            amount={
              rate !== null
                ? plainAmount(rate, t('dashboard.explorer.satPerVb'))
                : plainAmount(EMPTY_VALUE)
            }
            attention={isFast && (rate ?? 0) >= HIGH_FEE_RATE}
            label={
              isFast
                ? t('dashboard.explorer.nextBlock')
                : t('dashboard.explorer.economyFee')
            }
          />
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'mempool') {
      const filledSegments = Math.round(
        Math.min(1, Math.max(0, data.mempool.fillRatio)) * PROGRESS_SEGMENTS
      )
      const percent = Math.round(data.mempool.fillRatio * 100)
      const isCongested = data.mempool.fillRatio >= CONGESTED_RATIO

      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              icon={
                <SSIconMempool
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
              }
              label={t('dashboard.explorer.mempoolPressure')}
            />
            <SSDashboardAmount
              amount={plainAmount(percent, '%')}
              attention={isCongested}
            />
            <View style={styles.segmentTrack}>
              {Array.from({ length: PROGRESS_SEGMENTS }).map((_, index) => (
                <View
                  key={index}
                  style={[
                    styles.segment,
                    index < filledSegments &&
                      (isCongested
                        ? styles.segmentAttention
                        : styles.segmentActive)
                  ]}
                />
              ))}
            </View>
            <View style={styles.metaRow}>
              <SSDashboardMeta>
                {data.mempool.txCount !== null
                  ? t('dashboard.explorer.unconfirmedTxs', {
                      txCount: data.mempool.txCount.toLocaleString('en-US')
                    })
                  : t('dashboard.explorer.mempoolPending')}
              </SSDashboardMeta>
              {data.mempool.vsizeMb !== null && (
                <SSDashboardAmountSentence
                  amount={plainAmount(data.mempool.vsizeMb, 'vMB')}
                  template={AMOUNT_SLOT}
                />
              )}
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'difficulty') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              icon={
                <SSIconDifficult
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
              }
              label={t('navigation.item.difficulty')}
            />
            <SSDashboardAmount
              amount={plainAmount(data.difficulty.progressPercent, '%')}
            />
            <SSDashboardMeta>
              {data.difficulty.remainingBlocks !== null
                ? t('dashboard.explorer.blocksLeft', {
                    blocks:
                      data.difficulty.remainingBlocks.toLocaleString('en-US')
                  })
                : EMPTY_VALUE}
            </SSDashboardMeta>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'halving') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              icon={
                <SSIconHalving
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
              }
              label={t('navigation.item.halving')}
            />
            <SSDashboardAmount
              amount={plainAmount(data.halving.remainingBlocks ?? EMPTY_VALUE)}
            />
            <SSDashboardMeta>
              {data.halving.estimatedDays !== null
                ? t('dashboard.explorer.estimatedDays', {
                    days: data.halving.estimatedDays.toLocaleString('en-US')
                  })
                : EMPTY_VALUE}
            </SSDashboardMeta>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'nodeStatus') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              icon={
                <SSIconServer
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
              }
              label={t('navigation.item.node')}
              trailing={
                <View
                  style={[
                    styles.statusDot,
                    data.connected ? styles.statusLive : styles.statusIdle
                  ]}
                />
              }
            />
            <SSText size="lg" weight="light" numberOfLines={1}>
              {data.serverName || data.backend.toUpperCase()}
            </SSText>
            {data.connected ? (
              <SSDashboardMeta mono tone="faint" numberOfLines={1}>
                {data.backend.toUpperCase()}
              </SSDashboardMeta>
            ) : (
              <SSDashboardMeta tone="attention" numberOfLines={1}>
                {t('dashboard.explorer.disconnectedHint')}
              </SSDashboardMeta>
            )}
          </View>
        </SSDashboardCard>
      )
    }

    return (
      <SSDashboardCard tone={widget.tone}>
        <View style={styles.stack}>
          <SSDashboardWidgetHeader
            label={t('dashboard.explorer.quickLookup')}
          />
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
                <SSText size="xxs" uppercase style={styles.chipLabel}>
                  {getLookupLabel(item.key)}
                </SSText>
              </Pressable>
            ))}
          </View>
        </View>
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
  chipLabel: {
    color: DASHBOARD_TEXT_PRIMARY,
    letterSpacing: 0.8
  },
  chipPressed: {
    opacity: CHIP_PRESSED_OPACITY
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  details: {
    gap: 4
  },
  fillHeight: {
    flex: 1
  },
  lookupChip: {
    alignItems: 'center',
    backgroundColor: DASHBOARD_CHIP_FILL,
    borderColor: DASHBOARD_HAIRLINE,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 6
  },
  metaRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between'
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
    height: 6
  },
  segmentActive: {
    backgroundColor: Colors.gray[200]
  },
  segmentAttention: {
    backgroundColor: DASHBOARD_ATTENTION_COLOR
  },
  segmentTrack: {
    flexDirection: 'row',
    gap: 2,
    width: '100%'
  },
  spaceBetween: {
    flex: 1,
    gap: 18,
    justifyContent: 'space-between'
  },
  stack: {
    gap: 12
  },
  statusDot: {
    borderRadius: 4,
    height: 7,
    width: 7
  },
  statusIdle: {
    borderColor: Colors.gray[500],
    borderWidth: 1
  },
  statusLive: {
    backgroundColor: DASHBOARD_LIVE_DOT_COLOR
  }
})

export default SSExplorerDashboard
