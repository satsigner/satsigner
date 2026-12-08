import { StyleSheet, View } from 'react-native'
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Stop
} from 'react-native-svg'

import SSDashboardMeta from '@/components/dashboard/SSDashboardMeta'
import SSText from '@/components/SSText'
import {
  DASHBOARD_HAIRLINE,
  DASHBOARD_TEXT_FAINT,
  DASHBOARD_TEXT_PRIMARY
} from '@/constants/dashboard'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { ConverterPriceChartData } from '@/types/ui/dashboard'
import { PRIVACY_MASK, splitBtcPrice } from '@/utils/dashboardData'

const CHART_WIDTH = 300
const CHART_HEIGHT = 76
const CHART_PADDING_Y = 8
const STROKE_WIDTH = 1.5
const LAST_DOT_RADIUS = 2.5

type SSDashboardPriceChartProps = {
  chart: ConverterPriceChartData
  fiatCurrency: string
  privacyMode: boolean
}

function buildChartPaths(points: ConverterPriceChartData['points']) {
  const prices = points.map((p) => p.price)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  const span = max - min
  const usableHeight = CHART_HEIGHT - CHART_PADDING_Y * 2

  const firstTime = points[0]?.time ?? 0
  const lastTime = points.at(-1)?.time ?? firstTime
  const timeSpan = lastTime - firstTime

  const coords = points.map((point, index) => {
    const x =
      points.length > 1
        ? timeSpan > 0
          ? ((point.time - firstTime) / timeSpan) * CHART_WIDTH
          : (index / (points.length - 1)) * CHART_WIDTH
        : CHART_WIDTH / 2
    const normalized = span > 0 ? (point.price - min) / span : 0.5
    const y = CHART_PADDING_Y + (1 - normalized) * usableHeight
    return { x, y }
  })

  const linePath = coords
    .map(
      (coord, index) =>
        `${index === 0 ? 'M' : 'L'}${coord.x.toFixed(1)},${coord.y.toFixed(1)}`
    )
    .join(' ')

  const [first] = coords
  const last = coords.at(-1)
  const areaPath =
    first && last
      ? `${linePath} L${last.x.toFixed(1)},${CHART_HEIGHT} L${first.x.toFixed(1)},${CHART_HEIGHT} Z`
      : ''

  return { areaPath, last, linePath }
}

function formatChangePercent(change: number | null, privacyMode: boolean) {
  if (privacyMode) {
    return PRIVACY_MASK
  }
  if (change === null) {
    return ''
  }
  const sign = change > 0 ? '+' : ''
  return `${sign}${change.toFixed(1)}%`
}

function SSDashboardPriceChart({
  chart,
  fiatCurrency,
  privacyMode
}: SSDashboardPriceChartProps) {
  const hasSeries = chart.source !== 'none' && chart.points.length >= 2

  if (!hasSeries) {
    return (
      <View style={styles.emptyBox}>
        <Svg
          width="100%"
          height={CHART_HEIGHT}
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          preserveAspectRatio="none"
        >
          <Line
            x1="0"
            y1={CHART_HEIGHT / 2}
            x2={CHART_WIDTH}
            y2={CHART_HEIGHT / 2}
            stroke={Colors.gray[700]}
            strokeDasharray="4,4"
            strokeWidth="1"
          />
        </Svg>
        <View style={styles.emptyOverlay}>
          <SSText size="xs" style={styles.emptyTitle}>
            {t('dashboard.converter.chartNoData')}
          </SSText>
          <SSDashboardMeta tone="faint">
            {t('dashboard.converter.chartNoDataHint')}
          </SSDashboardMeta>
        </View>
      </View>
    )
  }

  const { areaPath, last, linePath } = buildChartPaths(chart.points)
  const changeLabel = formatChangePercent(
    chart.periodChangePercent,
    privacyMode
  )
  const isPositive = (chart.periodChangePercent ?? 0) >= 0
  const lowFormatted =
    chart.minPrice !== null && !privacyMode
      ? splitBtcPrice(chart.minPrice, fiatCurrency).value
      : PRIVACY_MASK
  const highFormatted =
    chart.maxPrice !== null && !privacyMode
      ? splitBtcPrice(chart.maxPrice, fiatCurrency).value
      : PRIVACY_MASK

  return (
    <SSVStack gap="xs">
      <Svg
        width="100%"
        height={CHART_HEIGHT}
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id="priceChartFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={Colors.white} stopOpacity="0.16" />
            <Stop offset="100%" stopColor={Colors.white} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Line
          x1="0"
          y1={CHART_PADDING_Y}
          x2={CHART_WIDTH}
          y2={CHART_PADDING_Y}
          stroke={DASHBOARD_HAIRLINE}
          strokeWidth="1"
        />
        <Line
          x1="0"
          y1={CHART_HEIGHT - CHART_PADDING_Y}
          x2={CHART_WIDTH}
          y2={CHART_HEIGHT - CHART_PADDING_Y}
          stroke={DASHBOARD_HAIRLINE}
          strokeWidth="1"
        />
        <Path d={areaPath} fill="url(#priceChartFill)" />
        <Path
          d={linePath}
          fill="none"
          stroke={DASHBOARD_TEXT_PRIMARY}
          strokeWidth={STROKE_WIDTH}
          strokeLinejoin="round"
        />
        {last && (
          <Circle
            cx={last.x}
            cy={last.y}
            r={LAST_DOT_RADIUS}
            fill={DASHBOARD_TEXT_PRIMARY}
          />
        )}
      </Svg>
      <SSHStack justifyBetween style={styles.footerRow}>
        <SSDashboardMeta mono tone="faint">
          {t('dashboard.converter.chartRange', {
            high: highFormatted,
            low: lowFormatted
          })}
        </SSDashboardMeta>
        {changeLabel !== '' && (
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
            {changeLabel}{' '}
            {t('dashboard.converter.chartPeriod', { days: chart.periodDays })}
          </SSText>
        )}
      </SSHStack>
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  emptyBox: {
    justifyContent: 'center',
    position: 'relative'
  },
  emptyOverlay: {
    alignItems: 'center',
    gap: 2,
    justifyContent: 'center',
    position: 'absolute',
    width: '100%'
  },
  emptyTitle: {
    color: Colors.gray[200]
  },
  footerRow: {
    alignItems: 'baseline'
  }
})

export default SSDashboardPriceChart
