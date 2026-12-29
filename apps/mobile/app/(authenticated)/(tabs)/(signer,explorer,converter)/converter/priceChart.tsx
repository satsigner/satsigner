import { useFont } from '@shopify/react-native-skia'
import { Stack, useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { CartesianChart, Line } from 'victory-native'

import SSDashboardPill from '@/components/dashboard/SSDashboardPill'
import SSDashboardSourceBadge from '@/components/dashboard/SSDashboardSourceBadge'
import SSButton from '@/components/SSButton'
import SSLoader from '@/components/SSLoader'
import SSText from '@/components/SSText'
import { DASHBOARD_HAIRLINE, DASHBOARD_TEXT_FAINT } from '@/constants/dashboard'
import { FIAT_DATA_SETTINGS_ROUTE } from '@/constants/routes'
import { useConverterPriceHistory } from '@/hooks/useConverterPriceHistory'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t, tn } from '@/locales'
import { Colors } from '@/styles'
import {
  CONVERTER_CHART_INTERVALS,
  DEFAULT_CONVERTER_CHART_INTERVAL,
  getChartPeriodLabel
} from '@/utils/converterPriceChart'
import { formatMaskedBtcPrice, formatPriceChange } from '@/utils/dashboardData'
import { maskAxisTick } from '@/utils/historyChart'
import {
  formatPriceAxisDate,
  formatPriceAxisValue,
  MAIN_HORIZONTAL_PAD_RATIO,
  PRICE_CHART_LOADER_SIZE,
  PRICE_CHART_PADDING,
  PRICE_CHART_TICK_COUNT,
  priceDomainFromData,
  toPriceChartPoints
} from '@/utils/priceChart'

const tl = tn('converter.priceChart')
const chartFont = require('@/assets/fonts/Geist-Medium.ttf')

const FULL_CHART_HEIGHT = 280
const LINE_STROKE_WIDTH = 1.75
const FONT_SIZE = 10

function renderPriceLine({
  points
}: {
  points: { price: Parameters<typeof Line>[0]['points'] }
}) {
  return (
    <Line
      points={points.price}
      color={Colors.white}
      strokeWidth={LINE_STROKE_WIDTH}
    />
  )
}

function PriceChartHeader() {
  return (
    <SSText uppercase style={styles.headerTitle}>
      {t('navigation.item.priceChart')}
    </SSText>
  )
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statTile}>
      <SSText size="xxs" uppercase color="muted">
        {label}
      </SSText>
      <SSText size="sm" type="mono" weight="medium" numberOfLines={1}>
        {value}
      </SSText>
    </View>
  )
}

export default function ConverterPriceChartPage() {
  const router = useRouter()
  const { width: screenWidth } = useWindowDimensions()
  const axisFont = useFont(chartFont, FONT_SIZE)
  const [chartInterval, setChartInterval] = useState(
    DEFAULT_CONVERTER_CHART_INTERVAL
  )
  const [logScale, setLogScale] = useState(false)

  const {
    btcPrice,
    chart,
    fetchHistoricalPrices,
    fiatCurrency,
    isLoadingRemote,
    privacyMode
  } = useConverterPriceHistory({
    fetchRemoteSeries: true,
    interval: chartInterval
  })

  const chartPoints = toPriceChartPoints(chart.points, logScale)
  const chartDomain = priceDomainFromData(chartPoints, logScale)
  const latestPointPrice = chart.points.at(-1)?.price ?? 0
  const spotPrice = btcPrice > 0 ? btcPrice : latestPointPrice
  const changeLabel = formatPriceChange(chart.periodChangePercent, privacyMode)
  const isPositive = (chart.periodChangePercent ?? 0) >= 0

  const firstPrice = chart.points[0]?.price ?? null
  const formatPrice = (price: number | null) =>
    formatMaskedBtcPrice(price, fiatCurrency, privacyMode)

  const chartBleedStyle = {
    marginLeft: -screenWidth * MAIN_HORIZONTAL_PAD_RATIO,
    width: screenWidth
  }

  const formatXLabel = (value: unknown) =>
    formatPriceAxisDate(Number(value), chart.periodDays)
  const formatYLabel = (value: unknown) =>
    formatPriceAxisValue(Number(value), chart.periodDays, logScale)

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: PriceChartHeader
        }}
      />
      <SSMainLayout>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <SSVStack gap="md">
            <SSHStack justifyBetween style={styles.topRow}>
              <SSVStack gap="none">
                <SSHStack gap="sm" style={styles.spotRow}>
                  <SSText size="3xl" type="mono" weight="light">
                    {formatPrice(spotPrice)}
                  </SSText>
                  <SSText size="md" color="muted">
                    {fiatCurrency}
                  </SSText>
                </SSHStack>
                {changeLabel !== null && (
                  <SSHStack gap="xs">
                    <SSText
                      size="xs"
                      type="mono"
                      style={{
                        color: privacyMode
                          ? DASHBOARD_TEXT_FAINT
                          : isPositive
                            ? Colors.mutedGreen
                            : Colors.mutedRed
                      }}
                    >
                      {changeLabel}
                    </SSText>
                    <SSText size="xs" color="muted">
                      {getChartPeriodLabel(chart)}
                    </SSText>
                  </SSHStack>
                )}
              </SSVStack>

              <SSDashboardSourceBadge
                label={chart.sourceLabel}
                source={chart.source}
              />
            </SSHStack>

            <SSHStack gap="xs" style={styles.intervalRow}>
              {CONVERTER_CHART_INTERVALS.map((option) => (
                <SSDashboardPill
                  key={option}
                  label={option}
                  onPress={() => setChartInterval(option)}
                  selected={option === chartInterval}
                  size="xs"
                  style={styles.intervalPill}
                />
              ))}
            </SSHStack>

            <SSHStack justifyBetween style={styles.controlsRow}>
              <SSText size="xs" color="muted">
                {tl('scaleLabel')}
              </SSText>
              <SSHStack gap="xs">
                <SSDashboardPill
                  label={tl('scaleLinear')}
                  onPress={() => setLogScale(false)}
                  selected={!logScale}
                  style={styles.scalePill}
                />
                <SSDashboardPill
                  label={tl('scaleLog')}
                  onPress={() => setLogScale(true)}
                  selected={logScale}
                  style={styles.scalePill}
                />
              </SSHStack>
            </SSHStack>

            {isLoadingRemote && chartPoints.length === 0 ? (
              <View style={[styles.chartLoading, chartBleedStyle]}>
                <SSLoader size={PRICE_CHART_LOADER_SIZE} />
              </View>
            ) : null}

            {chartPoints.length >= 2 && chartDomain ? (
              <View style={[styles.chartWrapper, chartBleedStyle]}>
                <CartesianChart
                  data={chartPoints}
                  xKey="x"
                  yKeys={['price']}
                  domain={chartDomain}
                  padding={PRICE_CHART_PADDING}
                  axisOptions={{
                    axisSide: { x: 'bottom', y: 'right' },
                    font: axisFont ?? undefined,
                    formatXLabel,
                    formatYLabel: privacyMode ? maskAxisTick : formatYLabel,
                    labelColor: {
                      x: Colors.gray[500],
                      y: Colors.gray[300]
                    },
                    labelOffset: { x: 4, y: 18 },
                    tickCount: PRICE_CHART_TICK_COUNT
                  }}
                >
                  {renderPriceLine}
                </CartesianChart>
              </View>
            ) : !isLoadingRemote ? (
              <SSVStack gap="sm" style={styles.emptyBox}>
                <SSText size="sm" color="muted">
                  {t('dashboard.converter.chartNoData')}
                </SSText>
                <SSText size="xs" color="muted">
                  {fetchHistoricalPrices
                    ? t('dashboard.converter.chartNoDataHint')
                    : tl('historicalDisabled')}
                </SSText>
                {!fetchHistoricalPrices && (
                  <SSButton
                    label={t('settings.fiat.openFiatDataSettings')}
                    variant="outline"
                    onPress={() => router.navigate(FIAT_DATA_SETTINGS_ROUTE)}
                  />
                )}
              </SSVStack>
            ) : null}

            <SSHStack gap="sm" style={styles.statsRow}>
              <StatTile
                label={tl('statLow')}
                value={formatPrice(chart.minPrice)}
              />
              <StatTile
                label={tl('statHigh')}
                value={formatPrice(chart.maxPrice)}
              />
              <StatTile
                label={tl('statOpen')}
                value={formatPrice(firstPrice)}
              />
            </SSHStack>
          </SSVStack>
        </ScrollView>
      </SSMainLayout>
    </>
  )
}

const styles = StyleSheet.create({
  chartLoading: {
    alignItems: 'center',
    height: FULL_CHART_HEIGHT,
    justifyContent: 'center'
  },
  chartWrapper: {
    height: FULL_CHART_HEIGHT
  },
  controlsRow: {
    alignItems: 'center'
  },
  emptyBox: {
    alignItems: 'center',
    borderColor: DASHBOARD_HAIRLINE,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 32
  },
  headerTitle: {
    letterSpacing: 1
  },
  intervalPill: {
    flex: 1,
    paddingVertical: 7
  },
  intervalRow: {
    width: '100%'
  },
  scalePill: {
    paddingHorizontal: 10
  },
  scrollContent: {
    paddingBottom: 32
  },
  spotRow: {
    alignItems: 'baseline'
  },
  statTile: {
    backgroundColor: Colors.gray[900],
    borderColor: DASHBOARD_HAIRLINE,
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 10
  },
  statsRow: {
    width: '100%'
  },
  topRow: {
    alignItems: 'flex-start'
  }
})
