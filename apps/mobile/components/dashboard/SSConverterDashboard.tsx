import type { Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import SSDashboardCard from '@/components/dashboard/SSDashboardCard'
import SSDashboardGrid from '@/components/dashboard/SSDashboardGrid'
import { SSIconCurrency, SSIconLightning, SSIconTime } from '@/components/icons'
import SSText from '@/components/SSText'
import {
  DASHBOARD_CHIP_FILL,
  DASHBOARD_CHIP_RADIUS,
  DASHBOARD_HAIRLINE
} from '@/constants/dashboard'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { ConverterDashboardData } from '@/types/ui/dashboard'
import {
  buildConverterDashboardWidgets,
  formatBtcPrice,
  formatFiatValue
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

    if (widget.kind === 'btcPrice') {
      return (
        <SSDashboardCard
          onPress={onPress}
          tone={widget.tone}
          style={styles.fillHeight}
        >
          <SSVStack gap="sm" style={styles.spaceBetween}>
            <SSHStack gap="xs" style={styles.inlineRow}>
              <SSIconCurrency
                width={WIDGET_ICON_SIZE}
                height={WIDGET_ICON_SIZE}
              />
              <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
                {t('dashboard.converter.btcRate', {
                  currency: data.fiatCurrency
                })}
              </SSText>
            </SSHStack>
            <SSText
              size="2xl"
              weight="light"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatBtcPrice(data.btcPrice, data.fiatCurrency)}
            </SSText>
            <SSText size="xs" color="muted">
              {data.btcPrice > 0
                ? t('dashboard.converter.tapToConvert')
                : t('dashboard.converter.priceFetchOff')}
            </SSText>
          </SSVStack>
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
          <SSVStack gap="xs" style={styles.spaceBetween}>
            <SSText
              size="xl"
              weight="light"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {data.satsPerFiatUnit > 0
                ? data.satsPerFiatUnit.toLocaleString('en-US')
                : '—'}
            </SSText>
            <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
              {t('dashboard.converter.satsPerFiat', {
                currency: data.fiatCurrency
              })}
            </SSText>
          </SSVStack>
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
          <SSVStack gap="xs" style={styles.spaceBetween}>
            <SSText
              size="lg"
              weight="light"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatFiatValue(
                ONE_HUNDRED_K_SATS,
                data.btcPrice,
                data.fiatCurrency
              )}
            </SSText>
            <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
              {t('dashboard.converter.oneHundredKSats')}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'quickPresets') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="sm">
            <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
              {t('dashboard.converter.quickReference')}
            </SSText>
            <View style={styles.presetGrid}>
              {data.quickPresets.map((preset) => (
                <View key={preset.label} style={styles.presetCell}>
                  <SSText size="xxs" color="muted" uppercase>
                    {preset.label}
                  </SSText>
                  <SSText size="xs" numberOfLines={1}>
                    {formatFiatValue(
                      preset.sats,
                      data.btcPrice,
                      data.fiatCurrency
                    )}
                  </SSText>
                </View>
              ))}
            </View>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    if (widget.kind === 'energy') {
      return (
        <SSDashboardCard onPress={onPress} tone={widget.tone}>
          <SSVStack gap="xs">
            <SSHStack gap="xs" style={styles.inlineRow}>
              <SSIconLightning
                width={WIDGET_ICON_SIZE}
                height={WIDGET_ICON_SIZE}
              />
              <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
                {t('navigation.item.energy')}
              </SSText>
            </SSHStack>
            <SSText size="md" weight="light" numberOfLines={1}>
              {data.energy.configured
                ? data.energy.opReturnContent ||
                  t('dashboard.converter.energyConfigured')
                : t('dashboard.converter.energyNotConfigured')}
            </SSText>
            <SSText size="xs" color="muted" numberOfLines={1}>
              {data.energy.configured
                ? data.energy.rpcUrl || data.energy.miningAddress
                : t('dashboard.converter.energyHint')}
            </SSText>
          </SSVStack>
        </SSDashboardCard>
      )
    }

    return (
      <SSDashboardCard onPress={onPress} tone={widget.tone}>
        <SSVStack gap="xs">
          <SSHStack gap="xs" style={styles.inlineRow}>
            <SSIconTime width={WIDGET_ICON_SIZE} height={WIDGET_ICON_SIZE} />
            <SSText uppercase size="xxs" color="muted" style={styles.kicker}>
              {t('navigation.item.time')}
            </SSText>
          </SSHStack>
          <SSText
            size="xl"
            weight="light"
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {data.blockHeight !== null
              ? `#${data.blockHeight.toLocaleString('en-US')}`
              : t('dashboard.converter.timeSoon')}
          </SSText>
          <SSText size="xs" color="muted" numberOfLines={1}>
            {data.halvingRemainingBlocks !== null
              ? t('dashboard.converter.blocksToHalving', {
                  blocks: data.halvingRemainingBlocks.toLocaleString('en-US')
                })
              : t('dashboard.converter.blockClockLabel')}
          </SSText>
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
  fillHeight: {
    flex: 1
  },
  inlineRow: {
    alignItems: 'center'
  },
  kicker: {
    letterSpacing: 1
  },
  presetCell: {
    backgroundColor: DASHBOARD_CHIP_FILL,
    borderColor: DASHBOARD_HAIRLINE,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    flexBasis: '48%',
    flexGrow: 1,
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  spaceBetween: {
    flex: 1,
    justifyContent: 'space-between'
  }
})

export default SSConverterDashboard
