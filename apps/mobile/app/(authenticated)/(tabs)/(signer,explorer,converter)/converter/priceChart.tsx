import { useFont } from '@shopify/react-native-skia'
import { Stack, useRouter } from 'expo-router'
import { useState } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View
} from 'react-native'
import { CartesianChart, Line } from 'victory-native'

import SSButton from '@/components/SSButton'
import SSLoader from '@/components/SSLoader'
import SSText from '@/components/SSText'
import {
  DASHBOARD_CHIP_RADIUS,
  DASHBOARD_HAIRLINE,
  DASHBOARD_HAIRLINE_STRONG,
  DASHBOARD_LIVE_DOT_COLOR,
  DASHBOARD_TEXT_FAINT,
  DASHBOARD_TEXT_PRIMARY
} from '@/constants/dashboard'
import { FIAT_DATA_SETTINGS_ROUTE } from '@/constants/routes'
import { MS_PER_SECOND } from '@/constants/time'
import { useConverterPriceHistory } from '@/hooks/useConverterPriceHistory'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t, tn } from '@/locales'
import { Colors } from '@/styles'
import type {
  ConverterPriceChartInterval,
  ConverterPricePoint
} from '@/types/ui/dashboard'
import { CONVERTER_CHART_INTERVALS } from '@/utils/converterPriceChart'
import { PRIVACY_MASK, splitBtcPrice } from '@/utils/dashboardData'
import {
  formatCompactFiat,
  MAIN_HORIZONTAL_PAD_RATIO,
  PRICE_CHART_LOADER_SIZE,
  PRICE_CHART_PADDING,
  PRICE_CHART_TICK_COUNT,
  priceDomainFromData
} from '@/utils/priceChart'
import type { PriceChartPoint } from '@/utils/priceChart'

const tl = tn('converter.priceChart')
const chartFont = require('@/assets/fonts/Geist-Medium.ttf')

const FULL_CHART_HEIGHT = 280
const LINE_STROKE_WIDTH = 1.75
const FONT_SIZE = 10

const SHORT_TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit'
})
const DAY_MONTH_FORMATTER = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short'
})
const MONTH_YEAR_FORMATTER = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  year: '2-digit'
})
const YEAR_FORMATTER = new Intl.DateTimeFormat(undefined, {
  year: 'numeric'
})

function formatAxisDate(
  timestampSec: number,
  interval: ConverterPriceChartInterval
): string {
  const date = new Date(timestampSec * MS_PER_SECOND)
  if (interval === '1D') {
    return SHORT_TIME_FORMATTER.format(date)
  }
  if (interval === '1M' || interval === 'YTD') {
    return DAY_MONTH_FORMATTER.format(date)
  }
  if (interval === '1Y') {
    return MONTH_YEAR_FORMATTER.format(date)
  }
  return YEAR_FORMATTER.format(date)
}

function toChartPoints(
  points: ConverterPricePoint[],
  logScale: boolean
): PriceChartPoint[] {
  return points
    .filter((point) => point.price > 0)
    .map((point) => ({
      price: logScale ? Math.log10(point.price) : point.price,
      x: point.time
    }))
}

function formatYValue(value: number, logScale: boolean): string {
  const linear = logScale ? 10 ** value : value
  return formatCompactFiat(linear)
}

function formatChangeLabel(
  changePercent: number | null,
  privacyMode: boolean
): string | null {
  if (privacyMode) {
    return PRIVACY_MASK
  }
  if (changePercent === null) {
    return null
  }
  const sign = changePercent > 0 ? '+' : ''
  return `${sign}${changePercent.toFixed(1)}%`
}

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
  const [logScale, setLogScale] = useState(false)

  const {
    btcPrice,
    chart,
    fetchHistoricalPrices,
    fiatCurrency,
    interval,
    isLoadingRemote,
    privacyMode,
    setInterval
  } = useConverterPriceHistory({ fetchRemoteSeries: true })

  const chartPoints = toChartPoints(chart.points, logScale)
  const chartDomain = priceDomainFromData(chartPoints)
  const latestPointPrice = chart.points.at(-1)?.price ?? 0
  const spotPrice = btcPrice > 0 ? btcPrice : latestPointPrice
  const spotDisplay =
    privacyMode || spotPrice <= 0
      ? privacyMode
        ? PRIVACY_MASK
        : '--'
      : splitBtcPrice(spotPrice, fiatCurrency).value

  const changeLabel = formatChangeLabel(chart.periodChangePercent, privacyMode)
  const isPositive = (chart.periodChangePercent ?? 0) >= 0

  const firstPrice = chart.points[0]?.price ?? null
  const lowDisplay =
    chart.minPrice !== null && !privacyMode
      ? splitBtcPrice(chart.minPrice, fiatCurrency).value
      : privacyMode
        ? PRIVACY_MASK
        : '--'
  const highDisplay =
    chart.maxPrice !== null && !privacyMode
      ? splitBtcPrice(chart.maxPrice, fiatCurrency).value
      : privacyMode
        ? PRIVACY_MASK
        : '--'
  const openDisplay =
    firstPrice !== null && !privacyMode
      ? splitBtcPrice(firstPrice, fiatCurrency).value
      : privacyMode
        ? PRIVACY_MASK
        : '--'

  const chartBleedStyle = {
    marginLeft: -screenWidth * MAIN_HORIZONTAL_PAD_RATIO,
    width: screenWidth
  }

  const formatXLabel = (value: unknown) =>
    formatAxisDate(Number(value), interval)
  const formatYLabel = (value: unknown) => formatYValue(Number(value), logScale)

  const dotColor =
    chart.source === 'remote'
      ? DASHBOARD_LIVE_DOT_COLOR
      : chart.source === 'local'
        ? Colors.gray[200]
        : Colors.gray[600]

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
                    {spotDisplay}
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
                      {interval}
                    </SSText>
                  </SSHStack>
                )}
              </SSVStack>

              <SSHStack gap="xs" style={styles.sourceBadge}>
                <View
                  style={[styles.sourceDot, { backgroundColor: dotColor }]}
                />
                <SSText size="xxs" color="muted">
                  {chart.source === 'none'
                    ? t('dashboard.converter.sourceMissing')
                    : chart.sourceLabel}
                </SSText>
              </SSHStack>
            </SSHStack>

            <SSHStack gap="xs" style={styles.intervalRow}>
              {CONVERTER_CHART_INTERVALS.map((option) => {
                const selected = option === interval
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setInterval(option)}
                    style={({ pressed }) => [
                      styles.intervalPill,
                      selected && styles.intervalPillSelected,
                      pressed && styles.pressed
                    ]}
                  >
                    <SSText
                      size="xs"
                      type="mono"
                      weight={selected ? 'medium' : 'regular'}
                      style={
                        selected
                          ? styles.intervalTextSelected
                          : styles.intervalText
                      }
                    >
                      {option}
                    </SSText>
                  </Pressable>
                )
              })}
            </SSHStack>

            <SSHStack justifyBetween style={styles.controlsRow}>
              <SSText size="xs" color="muted">
                {tl('scaleLabel')}
              </SSText>
              <SSHStack gap="xs">
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: !logScale }}
                  onPress={() => setLogScale(false)}
                  style={({ pressed }) => [
                    styles.scalePill,
                    !logScale && styles.intervalPillSelected,
                    pressed && styles.pressed
                  ]}
                >
                  <SSText
                    size="xxs"
                    type="mono"
                    style={
                      !logScale
                        ? styles.intervalTextSelected
                        : styles.intervalText
                    }
                  >
                    {tl('scaleLinear')}
                  </SSText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: logScale }}
                  onPress={() => setLogScale(true)}
                  style={({ pressed }) => [
                    styles.scalePill,
                    logScale && styles.intervalPillSelected,
                    pressed && styles.pressed
                  ]}
                >
                  <SSText
                    size="xxs"
                    type="mono"
                    style={
                      logScale
                        ? styles.intervalTextSelected
                        : styles.intervalText
                    }
                  >
                    {tl('scaleLog')}
                  </SSText>
                </Pressable>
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
                    formatYLabel,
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
              <StatTile label={tl('statLow')} value={lowDisplay} />
              <StatTile label={tl('statHigh')} value={highDisplay} />
              <StatTile label={tl('statOpen')} value={openDisplay} />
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
    alignItems: 'center',
    borderColor: DASHBOARD_HAIRLINE,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 7
  },
  intervalPillSelected: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderColor: DASHBOARD_HAIRLINE_STRONG
  },
  intervalRow: {
    width: '100%'
  },
  intervalText: {
    color: DASHBOARD_TEXT_FAINT
  },
  intervalTextSelected: {
    color: DASHBOARD_TEXT_PRIMARY
  },
  pressed: {
    opacity: 0.6
  },
  scalePill: {
    borderColor: DASHBOARD_HAIRLINE,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  scrollContent: {
    paddingBottom: 32
  },
  sourceBadge: {
    alignItems: 'center',
    borderColor: DASHBOARD_HAIRLINE_STRONG,
    borderRadius: DASHBOARD_CHIP_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3
  },
  sourceDot: {
    borderRadius: 3,
    height: 6,
    width: 6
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
