import type { Href } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import SSDashboardAmount from '@/components/dashboard/SSDashboardAmount'
import SSDashboardBar from '@/components/dashboard/SSDashboardBar'
import SSDashboardCard from '@/components/dashboard/SSDashboardCard'
import SSDashboardChip from '@/components/dashboard/SSDashboardChip'
import SSDashboardGrid from '@/components/dashboard/SSDashboardGrid'
import SSDashboardKicker from '@/components/dashboard/SSDashboardKicker'
import SSDashboardMeta from '@/components/dashboard/SSDashboardMeta'
import SSDashboardPriceChart from '@/components/dashboard/SSDashboardPriceChart'
import SSDashboardQuickActions from '@/components/dashboard/SSDashboardQuickActions'
import type { DashboardQuickActionItem } from '@/components/dashboard/SSDashboardQuickActions'
import SSDashboardStat from '@/components/dashboard/SSDashboardStat'
import SSDashboardWidgetHeader from '@/components/dashboard/SSDashboardWidgetHeader'
import {
  SSIconCurrency,
  SSIconFiat,
  SSIconHistoryChart,
  SSIconLightning,
  SSIconTime
} from '@/components/icons'
import SSText from '@/components/SSText'
import {
  DASHBOARD_CHIP_RADIUS,
  DASHBOARD_HAIRLINE_STRONG,
  DASHBOARD_LIVE_DOT_COLOR
} from '@/constants/dashboard'
import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type {
  ConverterDashboardData,
  ConverterPriceChartInterval,
  ConverterPriceChartSource
} from '@/types/ui/dashboard'
import { formatMonthYear } from '@/utils/bitcoinTime'
import {
  CONVERTER_DASHBOARD_CHART_INTERVALS,
  DEFAULT_CONVERTER_CHART_INTERVAL
} from '@/utils/converterPriceChart'
import {
  buildConverterDashboardWidgets,
  plainAmount,
  splitBtcPrice,
  splitFiatAmount,
  splitSatsPerFiat
} from '@/utils/dashboardData'
import type { ConverterWidgetDescriptor } from '@/utils/dashboardData'
import { planDashboardLayout } from '@/utils/dashboardLayout'

const WIDGET_ICON_SIZE = 14
const ONE_HUNDRED_K_SATS = 100_000

type SSConverterDashboardProps = {
  data: ConverterDashboardData
  chartInterval?: ConverterPriceChartInterval
  onChartIntervalChange?: (interval: ConverterPriceChartInterval) => void
  layoutKey?: string
  onNavigate?: (route: Href) => void
}

function SourceBadge({
  source,
  label
}: {
  source: ConverterPriceChartSource
  label: string
}) {
  const displayLabel =
    source === 'none'
      ? t('dashboard.converter.sourceMissing')
      : label || t('dashboard.converter.sourceLocal')
  const dotColor =
    source === 'remote'
      ? DASHBOARD_LIVE_DOT_COLOR
      : source === 'local'
        ? Colors.gray[200]
        : Colors.gray[600]

  return (
    <SSHStack gap="xs" style={styles.sourceBadge}>
      <View style={[styles.sourceDot, { backgroundColor: dotColor }]} />
      <SSDashboardMeta tone="faint">{displayLabel}</SSDashboardMeta>
    </SSHStack>
  )
}

function SSConverterDashboard({
  data,
  chartInterval,
  onChartIntervalChange,
  layoutKey = 'converter-live',
  onNavigate
}: SSConverterDashboardProps) {
  const [fallbackInterval, setFallbackInterval] =
    useState<ConverterPriceChartInterval>(
      data.priceChart.interval ?? DEFAULT_CONVERTER_CHART_INTERVAL
    )
  const activeInterval = chartInterval ?? fallbackInterval
  const handleIntervalChange = onChartIntervalChange ?? setFallbackInterval
  const widgets = buildConverterDashboardWidgets(data)
  const bands = planDashboardLayout(widgets)

  function openRoute(route?: Href) {
    if (route && onNavigate) {
      onNavigate(route)
    }
  }

  function renderWidget(widget: ConverterWidgetDescriptor) {
    const onPress = widget.route ? () => openRoute(widget.route) : undefined
    const fiat = (sats: number) =>
      splitFiatAmount(sats, data.btcPrice, data.fiatCurrency, data.privacyMode)

    if (widget.kind === 'btcPrice') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetween}>
            <View style={styles.stack}>
              <SSDashboardWidgetHeader
                icon={
                  <SSIconCurrency
                    width={WIDGET_ICON_SIZE}
                    height={WIDGET_ICON_SIZE}
                  />
                }
                label={t('dashboard.converter.btcRate', {
                  currency: data.fiatCurrency
                })}
                trailing={
                  <SourceBadge
                    source={data.priceSource}
                    label={data.priceSourceLabel}
                  />
                }
              />
              <SSDashboardAmount
                amount={splitBtcPrice(data.btcPrice, data.fiatCurrency)}
                variant="hero"
              />
            </View>
            <SSDashboardMeta tone="faint">
              {data.btcPrice > 0
                ? t('dashboard.converter.tapToConvert')
                : t('dashboard.converter.priceFetchOff')}
            </SSDashboardMeta>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'satsPerFiat') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSDashboardStat
            amount={splitSatsPerFiat(data.satsPerFiatUnit, t('bitcoin.sats'))}
            label={t('dashboard.converter.satsPerFiat', {
              currency: data.fiatCurrency
            })}
          />
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'oneHundredKSats') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSDashboardStat
            amount={fiat(ONE_HUNDRED_K_SATS)}
            label={t('dashboard.converter.oneHundredKSats')}
          />
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'priceChart') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              icon={
                <SSIconHistoryChart
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
              }
              label={`${t('dashboard.converter.chartTitle')} · ${data.fiatCurrency}`}
              trailing={
                <SourceBadge
                  source={data.priceChart.source}
                  label={data.priceChart.sourceLabel}
                />
              }
            />
            <SSDashboardPriceChart
              chart={data.priceChart}
              fiatCurrency={data.fiatCurrency}
              intervals={CONVERTER_DASHBOARD_CHART_INTERVALS}
              onSelectInterval={handleIntervalChange}
              privacyMode={data.privacyMode}
              selectedInterval={activeInterval}
            />
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'quickPresets') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              label={t('dashboard.converter.quickReference')}
            />
            <View style={styles.presetGrid}>
              {data.quickPresets.map((preset) => (
                <SSDashboardChip
                  key={preset.labelKey}
                  style={styles.presetCell}
                >
                  <SSDashboardKicker>{t(preset.labelKey)}</SSDashboardKicker>
                  <SSDashboardAmount
                    amount={fiat(preset.sats)}
                    variant="secondary"
                  />
                </SSDashboardChip>
              ))}
            </View>
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'energy') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <View style={styles.spaceBetweenTight}>
            <View style={styles.stack}>
              <SSDashboardWidgetHeader
                icon={
                  <SSIconLightning
                    width={WIDGET_ICON_SIZE}
                    height={WIDGET_ICON_SIZE}
                  />
                }
                label={t('navigation.item.energy')}
                trailing={
                  <View
                    style={[
                      styles.statusDot,
                      data.energy.configured
                        ? styles.statusLive
                        : styles.statusIdle
                    ]}
                  />
                }
              />
              <SSText size="lg" weight="light" numberOfLines={1}>
                {data.energy.configured
                  ? data.energy.opReturnContent ||
                    t('dashboard.converter.energyConfigured')
                  : t('dashboard.converter.energyNotConfigured')}
              </SSText>
            </View>
            {data.energy.configured ? (
              <SSDashboardMeta
                ellipsizeMode="middle"
                mono
                numberOfLines={1}
                tone="faint"
              >
                {data.energy.rpcUrl || data.energy.miningAddress}
              </SSDashboardMeta>
            ) : (
              <SSDashboardMeta numberOfLines={1}>
                {t('dashboard.converter.energyHint')}
              </SSDashboardMeta>
            )}
          </View>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'quickActions') {
      const actions: DashboardQuickActionItem[] = [
        {
          icon: (color, size) => (
            <SSIconCurrency width={size} height={size} color={color} />
          ),
          id: 'currency',
          label: t('navigation.item.currency'),
          onPress: () => openRoute('/converter/currency')
        },
        {
          icon: (color, size) => (
            <SSIconHistoryChart width={size} height={size} color={color} />
          ),
          id: 'price-chart',
          label: t('navigation.item.priceChart'),
          onPress: () => openRoute('/converter/priceChart')
        },
        {
          icon: (color, size) => (
            <SSIconTime width={size} height={size} color={color} />
          ),
          id: 'time',
          label: t('navigation.item.time'),
          onPress: () => openRoute('/converter/time')
        },
        {
          icon: (color, size) => (
            <SSIconFiat width={size} height={size} color={color} />
          ),
          id: 'fiat-settings',
          label: t('settings.fiat.title'),
          onPress: () => openRoute('/settings/fiat')
        }
      ]
      return (
        <SSDashboardQuickActions
          title={t('dashboard.quickActions.title')}
          actions={actions}
        />
      )
    }

    return (
      <SSDashboardCard onPress={onPress} tone={widget.tone}>
        <View style={styles.spaceBetweenTight}>
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              icon={
                <SSIconTime
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
              }
              label={t('navigation.item.time')}
            />
            {data.blockHeight !== null ? (
              <SSDashboardAmount amount={plainAmount(data.blockHeight)} />
            ) : (
              <SSText size="lg" weight="light">
                {t('dashboard.explorer.awaitingBlock')}
              </SSText>
            )}
          </View>
          <View style={styles.details}>
            {data.blockHeight !== null && (
              <SSDashboardBar
                height={3}
                progress={data.halvingProgressPercent / 100}
              />
            )}
            <SSDashboardMeta tone="secondary" numberOfLines={1}>
              {data.nextHalvingTimestampSec !== null
                ? t('dashboard.converter.nextHalvingOn', {
                    date: formatMonthYear(data.nextHalvingTimestampSec)
                  })
                : t('dashboard.converter.blockClockLabel')}
            </SSDashboardMeta>
            {data.halvingRemainingBlocks !== null && (
              <SSDashboardMeta tone="faint" numberOfLines={1}>
                {t('dashboard.converter.blocksToHalving', {
                  blocks: data.halvingRemainingBlocks.toLocaleString('en-US')
                })}
              </SSDashboardMeta>
            )}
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
  details: {
    gap: 5
  },
  presetCell: {
    alignItems: 'stretch',
    flexBasis: '48%',
    flexDirection: 'column',
    flexGrow: 1,
    gap: 6,
    paddingVertical: 9
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  sourceBadge: {
    borderColor: DASHBOARD_HAIRLINE_STRONG,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1
  },
  sourceDot: {
    borderRadius: 3,
    height: 5,
    width: 5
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
  },
  statusIdle: {
    borderColor: Colors.gray[500],
    borderWidth: 1
  },
  statusLive: {
    backgroundColor: DASHBOARD_LIVE_DOT_COLOR
  }
})

export default SSConverterDashboard
