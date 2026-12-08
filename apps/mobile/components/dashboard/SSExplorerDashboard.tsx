import type { Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import SSDashboardAmount from '@/components/dashboard/SSDashboardAmount'
import SSDashboardAmountSentence from '@/components/dashboard/SSDashboardAmountSentence'
import SSDashboardBar from '@/components/dashboard/SSDashboardBar'
import SSDashboardCard from '@/components/dashboard/SSDashboardCard'
import SSDashboardChip from '@/components/dashboard/SSDashboardChip'
import SSDashboardGrid from '@/components/dashboard/SSDashboardGrid'
import SSDashboardMeta from '@/components/dashboard/SSDashboardMeta'
import SSDashboardQuickActions from '@/components/dashboard/SSDashboardQuickActions'
import type { DashboardQuickActionItem } from '@/components/dashboard/SSDashboardQuickActions'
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
  DASHBOARD_CHIP_RADIUS,
  DASHBOARD_HAIRLINE_STRONG,
  DASHBOARD_TEXT_MUTED,
  DASHBOARD_TEXT_PRIMARY
} from '@/constants/dashboard'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type {
  ExplorerDashboardData,
  ExplorerNetwork
} from '@/types/ui/dashboard'
import {
  AMOUNT_SLOT,
  buildExplorerDashboardWidgets,
  EMPTY_VALUE,
  MINUTES_PER_BLOCK,
  plainAmount
} from '@/utils/dashboardData'
import type { ExplorerWidgetDescriptor } from '@/utils/dashboardData'
import { planDashboardLayout } from '@/utils/dashboardLayout'
import { serverStatusDotColor } from '@/utils/serverStatusDisplay'

const WIDGET_ICON_SIZE = 14
const PROGRESS_SEGMENTS = 20
const HIGH_FEE_RATE = 40
const CONGESTED_RATIO = 0.8

type SSExplorerDashboardProps = {
  data: ExplorerDashboardData
  layoutKey?: string
  onNavigate?: (route: Href) => void
  onSelectNetwork?: (network: ExplorerNetwork) => void
}

const EXPLORER_NETWORKS: ExplorerNetwork[] = ['bitcoin', 'signet']

function getNetworkLabel(network: ExplorerNetwork) {
  return network === 'bitcoin'
    ? t('bitcoin.network.mainnet')
    : t('bitcoin.network.signet')
}

function getNetworkNote(data: ExplorerDashboardData) {
  if (data.networkFallback) {
    return t('dashboard.explorer.networkNoteFallback')
  }
  if (data.preferredNetwork === 'signet') {
    return t('dashboard.explorer.networkNoteSignet')
  }
  return t('dashboard.explorer.networkNoteDefault')
}

type QuickLookupKey = 'block' | 'transaction' | 'address' | 'chain'

const QUICK_LOOKUP_ITEMS: { key: QuickLookupKey; route: Href }[] = [
  { key: 'block', route: '/explorer/block' },
  { key: 'transaction', route: '/explorer/transaction' },
  { key: 'address', route: '/explorer/address' },
  { key: 'chain', route: '/explorer/chain' }
]

function renderLookupIcon(key: QuickLookupKey, color: string, size: number) {
  if (key === 'block') {
    return <SSIconBlock width={size} height={size} color={color} />
  }
  if (key === 'transaction') {
    return <SSIconTransaction width={size} height={size} color={color} />
  }
  if (key === 'address') {
    return <SSIconBubbles width={size} height={size} color={color} />
  }
  return <SSIconChain width={size} height={size} color={color} />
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
  return t('navigation.item.chain')
}

function SSExplorerDashboard({
  data,
  layoutKey = 'explorer-live',
  onNavigate,
  onSelectNetwork
}: SSExplorerDashboardProps) {
  const widgets = buildExplorerDashboardWidgets(data)
  const bands = planDashboardLayout(widgets)
  const maxFee = Math.max(data.fees.fast ?? 0, data.fees.economy ?? 0, 1)

  function openRoute(route?: Href) {
    if (route && onNavigate) {
      onNavigate(route)
    }
  }

  function renderWidget(widget: ExplorerWidgetDescriptor) {
    const onPress = widget.route ? () => openRoute(widget.route) : undefined

    if (widget.kind === 'networkToggle') {
      return (
        <SSDashboardCard tone={widget.tone}>
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              icon={
                <SSIconNetwork
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
              }
              label={t('dashboard.explorer.networkTitle')}
              trailing={
                data.networkFallback && (
                  <SSDashboardMeta tone="attention">
                    {t('dashboard.explorer.networkFallbackBadge')}
                  </SSDashboardMeta>
                )
              }
            />
            <View style={styles.segmentedControl}>
              {EXPLORER_NETWORKS.map((network) => (
                <View key={network} style={styles.segmentedOption}>
                  <SSDashboardChip
                    accessibilityLabel={getNetworkLabel(network)}
                    onPress={() => onSelectNetwork?.(network)}
                    selected={data.network === network}
                    style={styles.segmentedChip}
                  >
                    <SSText
                      uppercase
                      size="xs"
                      weight={data.network === network ? 'medium' : 'regular'}
                      style={
                        data.network === network
                          ? styles.chipLabel
                          : styles.chipLabelIdle
                      }
                    >
                      {getNetworkLabel(network)}
                    </SSText>
                  </SSDashboardChip>
                </View>
              ))}
            </View>
            <SSDashboardMeta
              tone={data.networkFallback ? 'attention' : 'faint'}
            >
              {getNetworkNote(data)}
            </SSDashboardMeta>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'chaintip') {
      const cadenceProgress =
        data.minutesSinceBlock !== null
          ? Math.min(1, data.minutesSinceBlock / MINUTES_PER_BLOCK)
          : null
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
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
              {cadenceProgress !== null && (
                <SSDashboardBar
                  height={3}
                  progress={cadenceProgress}
                  fillColor={
                    (data.minutesSinceBlock ?? 0) > MINUTES_PER_BLOCK
                      ? Colors.warning
                      : Colors.gray[200]
                  }
                />
              )}
              <View style={styles.metaRow}>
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
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'feeFast' || widget.kind === 'feeEconomy') {
      const isFast = widget.kind === 'feeFast'
      const rate = isFast ? data.fees.fast : data.fees.economy
      const barProgress = rate !== null ? Math.min(1, rate / maxFee) : null
      const isHigh = isFast && (rate ?? 0) >= HIGH_FEE_RATE
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetweenTight}>
            <SSDashboardStat
              amount={
                rate !== null
                  ? plainAmount(rate, t('dashboard.explorer.satPerVb'))
                  : plainAmount(EMPTY_VALUE)
              }
              attention={isHigh}
              label={
                isFast
                  ? t('dashboard.explorer.nextBlock')
                  : t('dashboard.explorer.economyFee')
              }
            />
            <SSDashboardBar
              height={3}
              progress={barProgress}
              fillColor={
                isHigh
                  ? Colors.warning
                  : isFast
                    ? Colors.gray[100]
                    : Colors.gray[400]
              }
            />
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'mempool') {
      const hasFill = data.mempool.fillRatio !== null
      const ratio = data.mempool.fillRatio ?? 0
      const filledSegments = hasFill
        ? Math.round(Math.min(1, Math.max(0, ratio)) * PROGRESS_SEGMENTS)
        : 0
      const percent = Math.round(ratio * 100)
      const isCongested = hasFill && ratio >= CONGESTED_RATIO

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
              amount={
                hasFill ? plainAmount(percent, '%') : plainAmount(EMPTY_VALUE)
              }
              attention={isCongested}
            />
            <View style={styles.segmentBlock}>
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
              <View style={styles.scaleRow}>
                <SSDashboardMeta mono tone="faint">
                  0
                </SSDashboardMeta>
                <SSDashboardMeta mono tone="faint">
                  150
                </SSDashboardMeta>
                <SSDashboardMeta mono tone="faint">
                  300 vMB
                </SSDashboardMeta>
              </View>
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
      const progress =
        data.difficulty.remainingBlocks !== null
          ? data.difficulty.progressPercent / 100
          : null
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetweenTight}>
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
                amount={
                  data.difficulty.remainingBlocks !== null
                    ? plainAmount(data.difficulty.progressPercent, '%')
                    : plainAmount(EMPTY_VALUE)
                }
              />
            </View>
            <View style={styles.details}>
              <SSDashboardBar height={3} progress={progress} />
              <SSDashboardMeta>
                {data.difficulty.remainingBlocks !== null
                  ? t('dashboard.explorer.blocksLeft', {
                      blocks:
                        data.difficulty.remainingBlocks.toLocaleString('en-US')
                    })
                  : EMPTY_VALUE}
              </SSDashboardMeta>
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'halving') {
      const progress =
        data.halving.remainingBlocks !== null
          ? data.halving.progressPercent / 100
          : null
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetweenTight}>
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
                amount={plainAmount(
                  data.halving.remainingBlocks ?? EMPTY_VALUE
                )}
              />
            </View>
            <View style={styles.details}>
              <SSDashboardBar height={3} progress={progress} />
              <SSDashboardMeta>
                {data.halving.estimatedDays !== null
                  ? t('dashboard.explorer.estimatedDays', {
                      days: data.halving.estimatedDays.toLocaleString('en-US')
                    })
                  : EMPTY_VALUE}
              </SSDashboardMeta>
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'nodeStatus') {
      const dotColor = serverStatusDotColor(
        data.connected ? 'connected' : 'failed',
        data.serverPrivacy
      )
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetweenTight}>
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
                    style={[styles.statusDot, { backgroundColor: dotColor }]}
                  />
                }
              />
              <SSText size="lg" weight="light" numberOfLines={1}>
                {data.serverName || data.backend.toUpperCase()}
              </SSText>
            </View>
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

    const lookupActions: DashboardQuickActionItem[] = QUICK_LOOKUP_ITEMS.map(
      (item, index) => ({
        icon: (color, size) => renderLookupIcon(item.key, color, size),
        id: item.key,
        label: getLookupLabel(item.key),
        onPress: () => openRoute(item.route),
        primary: index === 0
      })
    )

    return (
      <SSDashboardQuickActions
        title={t('dashboard.explorer.quickLookup')}
        actions={lookupActions}
      />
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
  chipLabelIdle: {
    color: DASHBOARD_TEXT_MUTED,
    letterSpacing: 0.8
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  details: {
    gap: 6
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
  scaleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between'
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
  segmentBlock: {
    gap: 4
  },
  segmentTrack: {
    flexDirection: 'row',
    gap: 2,
    width: '100%'
  },
  segmentedChip: {
    justifyContent: 'center',
    paddingVertical: 10
  },
  segmentedControl: {
    flexDirection: 'row',
    gap: 8
  },
  segmentedOption: {
    flex: 1
  },
  spaceBetween: {
    flex: 1,
    gap: 16,
    justifyContent: 'space-between'
  },
  spaceBetweenTight: {
    flex: 1,
    gap: 12,
    justifyContent: 'space-between'
  },
  stack: {
    gap: 10
  },
  statusDot: {
    borderRadius: 4,
    height: 7,
    width: 7
  }
})

export default SSExplorerDashboard
