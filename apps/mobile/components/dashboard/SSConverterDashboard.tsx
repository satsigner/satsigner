import type { Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import SSDashboardAmount from '@/components/dashboard/SSDashboardAmount'
import SSDashboardCard from '@/components/dashboard/SSDashboardCard'
import SSDashboardChip from '@/components/dashboard/SSDashboardChip'
import SSDashboardGrid from '@/components/dashboard/SSDashboardGrid'
import SSDashboardKicker from '@/components/dashboard/SSDashboardKicker'
import SSDashboardMeta from '@/components/dashboard/SSDashboardMeta'
import SSDashboardStat from '@/components/dashboard/SSDashboardStat'
import SSDashboardWidgetHeader from '@/components/dashboard/SSDashboardWidgetHeader'
import { SSIconCurrency, SSIconLightning, SSIconTime } from '@/components/icons'
import SSText from '@/components/SSText'
import { t } from '@/locales'
import type { ConverterDashboardData } from '@/types/ui/dashboard'
import { formatMonthYear } from '@/utils/bitcoinTime'
import {
  buildConverterDashboardWidgets,
  EMPTY_VALUE,
  plainAmount,
  splitBtcPrice,
  splitFiatAmount
} from '@/utils/dashboardData'
import type { ConverterWidgetDescriptor } from '@/utils/dashboardData'
import { planDashboardLayout } from '@/utils/dashboardLayout'

const WIDGET_ICON_SIZE = 14
const ONE_HUNDRED_K_SATS = 100_000

type SSConverterDashboardProps = {
  data: ConverterDashboardData
  layoutKey?: string
  onNavigate?: (route: Href) => void
}

function SSConverterDashboard({
  data,
  layoutKey = 'converter-live',
  onNavigate
}: SSConverterDashboardProps) {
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
      splitFiatAmount(sats, data.btcPrice, data.fiatCurrency)

    if (widget.kind === 'btcPrice') {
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
                  <SSIconCurrency
                    width={WIDGET_ICON_SIZE}
                    height={WIDGET_ICON_SIZE}
                  />
                }
                label={t('dashboard.converter.btcRate', {
                  currency: data.fiatCurrency
                })}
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
        <SSDashboardCard
          onPress={onPress}
          tone={widget.tone}
          style={styles.fillHeight}
        >
          <SSDashboardStat
            amount={
              data.satsPerFiatUnit > 0
                ? plainAmount(data.satsPerFiatUnit, t('bitcoin.sats'))
                : plainAmount(EMPTY_VALUE)
            }
            label={t('dashboard.converter.satsPerFiat', {
              currency: data.fiatCurrency
            })}
          />
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'oneHundredKSats') {
      return (
        <SSDashboardCard
          onPress={onPress}
          tone={widget.tone}
          style={styles.fillHeight}
        >
          <SSDashboardStat
            amount={fiat(ONE_HUNDRED_K_SATS)}
            label={t('dashboard.converter.oneHundredKSats')}
          />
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
                <SSDashboardChip key={preset.label} style={styles.presetCell}>
                  <SSDashboardKicker>{preset.label}</SSDashboardKicker>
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
          <View style={styles.stack}>
            <SSDashboardWidgetHeader
              icon={
                <SSIconLightning
                  width={WIDGET_ICON_SIZE}
                  height={WIDGET_ICON_SIZE}
                />
              }
              label={t('navigation.item.energy')}
            />
            <SSText size="lg" weight="light" numberOfLines={1}>
              {data.energy.configured
                ? data.energy.opReturnContent ||
                  t('dashboard.converter.energyConfigured')
                : t('dashboard.converter.energyNotConfigured')}
            </SSText>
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

    return (
      <SSDashboardCard onPress={onPress} tone={widget.tone}>
        <View style={styles.stack}>
          <SSDashboardWidgetHeader
            icon={
              <SSIconTime width={WIDGET_ICON_SIZE} height={WIDGET_ICON_SIZE} />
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
          <View style={styles.details}>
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
    gap: 4
  },
  fillHeight: {
    flex: 1
  },
  presetCell: {
    alignItems: 'flex-start',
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
  spaceBetween: {
    flex: 1,
    gap: 18,
    justifyContent: 'space-between'
  },
  stack: {
    gap: 12
  }
})

export default SSConverterDashboard
