import { Canvas, Group, Path, rect } from '@shopify/react-native-skia'
import { format } from 'd3-format'
import { scaleLinear, scaleTime } from 'd3-scale'
import { area, curveStepAfter, line } from 'd3-shape'
import { memo, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { GestureDetector } from 'react-native-gesture-handler'
import { useDerivedValue } from 'react-native-reanimated'

import {
  MemoizedCursorRenderer,
  MemoizedHistoryChartAreaSeries,
  MemoizedHistoryChartUtxoSeries,
  MemoizedTransactionInfoRenderer,
  MemoizedXAxisRenderer,
  MemoizedXScaleRenderer,
  MemoizedYScaleRenderer
} from '@/components/SSHistoryChartRenderers'
import { useGeistFonts } from '@/hooks/useGeistFonts'
import {
  useHistoryChartGestures,
  useHistoryChartLabels,
  useHistoryChartViewport
} from '@/hooks/useHistoryChart'
import type { HistoryChartSettings } from '@/hooks/useHistoryChartSettings'
import { Colors, Typography } from '@/styles'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'
import type { Rectangle } from '@/types/ui/geometry'
import type { BundledClose, HistoryChartData } from '@/types/ui/historyChart'
import { isHistoricalFiatAvailable } from '@/utils/fiat'
import {
  buildBalanceHistory,
  buildChartData,
  buildFiatChartPoints,
  buildFiatLinePath,
  buildTransactionsMap,
  buildTxInfoLabels,
  buildTxXAxisLabels,
  buildUtxoLabels,
  buildUtxoRectangles,
  buildWalletAddresses,
  computeValidChartData,
  earliestChartDate,
  fiatDomainMax,
  fiatPointsInWindow,
  fiatSeriesColor,
  fiatYDomain,
  formatFiatAxisTick,
  historyChartMargin,
  FIAT_AXIS_LABEL_GAP,
  maxFiatValue,
  SATS_AXIS_LABEL_X,
  satsYDomain
} from '@/utils/historyChart'
import { viewportTransform } from '@/utils/historyChartViewport'

// Geometry drawn beyond each side of the visible window, in window widths, so
// a pan or pinch out has history to reveal before the gesture ends.
const GESTURE_PADDING_WINDOWS = 1

const FONT_STYLE = {
  fontFamily: Typography.geistSkiaFamily,
  fontSize: 10
} as const

type SSHistoryChartProps = Pick<
  DisplayPreferences,
  | 'btcPrice'
  | 'currencyUnit'
  | 'fiatCurrency'
  | 'fiatEnabled'
  | 'historicalFiatEnabled'
  | 'useZeroPadding'
> &
  HistoryChartSettings & {
    /** Bundled daily closes in `fiatCurrency`, for the historical fiat line. */
    priceCloses: BundledClose[]
    transactions: Transaction[]
    utxos: Utxo[]
    blockchainHeight?: number
    /** Called with the tapped UTXO's txid and vout to open its details. */
    onOpenUtxo: (txid: string, vout: number) => void
    /** Called with a transaction id to open its details. */
    onOpenTransaction: (txid: string) => void
  }

function SSHistoryChart({
  transactions,
  utxos,
  blockchainHeight,
  onOpenUtxo,
  onOpenTransaction,
  btcPrice,
  currencyUnit,
  fiatCurrency,
  fiatEnabled,
  historicalFiatEnabled,
  useZeroPadding,
  lockZoomToXAxis,
  showAmount,
  showFiatAtTxTime,
  showFiatOnChart,
  showFiatPercentageChange,
  showHistoricalFiatLine,
  showLabel,
  showOutputField,
  showTransactionInfo,
  priceCloses
}: SSHistoryChartProps) {
  const effectiveBtcPrice = fiatEnabled ? btcPrice : 0
  const zeroPadding = useZeroPadding || currencyUnit === 'btc'

  const [mountDate] = useState(() => new Date())
  const currentDate = useRef(mountDate)
  const labelRectRef = useRef<{ rect: Rectangle; id: string }[]>([])
  const viewport = useHistoryChartViewport(currentDate)
  const {
    containerSize,
    cursorX,
    cursorY,
    endDate,
    handleLayout,
    live,
    rendered,
    scale,
    startY
  } = viewport

  const walletAddresses = useMemo(
    () => buildWalletAddresses(transactions, utxos),
    [transactions, utxos]
  )

  const chartData: HistoryChartData[] = useMemo(
    () => buildChartData(transactions, mountDate),
    [mountDate, transactions]
  )

  const timeOffset =
    chartData.length > 0
      ? new Date(mountDate).setDate(mountDate.getDate() + 10) -
        chartData[0].date.getTime()
      : 0
  const startDate = useMemo<Date>(
    () => new Date(endDate.getTime() - timeOffset / scale),
    [endDate, scale, timeOffset]
  )

  const balanceHistory = useMemo(
    () => buildBalanceHistory(transactions, walletAddresses),
    [transactions, walletAddresses]
  )

  const [maxBalance, validChartData] = useMemo(
    () =>
      computeValidChartData(
        chartData,
        startDate,
        endDate,
        mountDate,
        lockZoomToXAxis
      ),
    [chartData, lockZoomToXAxis, mountDate, startDate, endDate]
  )

  const visibleSpanMs = endDate.getTime() - startDate.getTime()
  const geometryStartDate = new Date(
    startDate.getTime() - visibleSpanMs * GESTURE_PADDING_WINDOWS
  )
  const geometryEndDate = new Date(
    endDate.getTime() + visibleSpanMs * GESTURE_PADDING_WINDOWS
  )
  const [, geometryChartData] = computeValidChartData(
    chartData,
    geometryStartDate,
    geometryEndDate,
    mountDate,
    lockZoomToXAxis
  )

  const showFiatLine =
    showHistoricalFiatLine &&
    isHistoricalFiatAvailable({
      fetchCurrentPrices: fiatEnabled,
      fetchHistoricalPrices: historicalFiatEnabled
    })
  const transactionsMap = useMemo(
    () => buildTransactionsMap(transactions),
    [transactions]
  )

  const fiatSeries = useMemo(() => {
    if (!showFiatLine || chartData.length === 0) {
      return []
    }
    return buildFiatChartPoints({
      chartData,
      closes: priceCloses,
      endDate: mountDate,
      startDate: earliestChartDate(chartData)
    })
  }, [chartData, mountDate, priceCloses, showFiatLine])
  const fiatChartPoints = useMemo(
    () => fiatPointsInWindow(fiatSeries, startDate, endDate),
    [endDate, fiatSeries, startDate]
  )
  const geometryFiatChartPoints = fiatPointsInWindow(
    fiatSeries,
    geometryStartDate,
    geometryEndDate
  )
  const fiatColor = fiatSeriesColor(fiatCurrency)
  const maxFiatAll = maxFiatValue(fiatSeries.map((point) => point.value))
  const maxFiat = fiatDomainMax({
    fiatChartPoints,
    lockZoomToXAxis,
    seriesMax: maxFiatAll
  })
  const showFiatAxis = showFiatLine && maxFiatAll > 0
  const margin = historyChartMargin(showFiatAxis)

  const chartWidth = containerSize.width - margin.left - margin.right
  const chartHeight = containerSize.height - margin.top - margin.bottom

  const xScale = useMemo(
    () => scaleTime().domain([startDate, endDate]).range([0, chartWidth]),
    [chartWidth, endDate, startDate]
  )

  const yScale = useMemo(
    () =>
      scaleLinear()
        .domain(satsYDomain({ lockZoomToXAxis, maxBalance, scale, startY }))
        .range([chartHeight, 0]),
    [chartHeight, lockZoomToXAxis, maxBalance, scale, startY]
  )

  const fiatYScale = useMemo(
    () =>
      scaleLinear()
        .domain(
          fiatYDomain({ lockZoomToXAxis, maxBalance, maxFiat, scale, startY })
        )
        .range([chartHeight, 0]),
    [chartHeight, lockZoomToXAxis, maxBalance, maxFiat, scale, startY]
  )

  const fiatLinePath = showFiatAxis
    ? buildFiatLinePath(geometryFiatChartPoints, xScale, fiatYScale)
    : null

  const utxoRectangleData = useMemo(
    () =>
      buildUtxoRectangles({
        balanceHistory,
        currentDate: mountDate,
        maxX: chartWidth * (1 + GESTURE_PADDING_WINDOWS),
        minX: -chartWidth * GESTURE_PADDING_WINDOWS,
        transactions,
        xScale,
        yScale
      }),
    [balanceHistory, chartWidth, mountDate, transactions, xScale, yScale]
  )

  const utxoLabels = useMemo(
    () =>
      buildUtxoLabels({
        balanceHistory,
        currentDate: mountDate,
        maxX: chartWidth * (1 + GESTURE_PADDING_WINDOWS),
        minX: -chartWidth * GESTURE_PADDING_WINDOWS,
        transactions,
        xScale,
        yScale
      }),
    [balanceHistory, chartWidth, mountDate, transactions, xScale, yScale]
  )

  const combinedGesture = useHistoryChartGestures({
    chartHeight,
    chartWidth,
    currentDate,
    labelRectRef,
    lockZoomToXAxis,
    margin,
    maxBalance,
    onOpenTransaction,
    onOpenUtxo,
    showOutputField,
    showTransactionInfo,
    timeOffset,
    transactions,
    utxoRectangleData,
    validChartData,
    viewport,
    xScale
  })

  const lineGenerator = useMemo(
    () =>
      line<HistoryChartData>()
        .x((d) => xScale(d.date))
        .y((d) => yScale(d.balance))
        .curve(curveStepAfter),
    [xScale, yScale]
  )

  const areaGenerator = useMemo(
    () =>
      area<HistoryChartData>()
        .x((d) => xScale(d.date))
        .y0(chartHeight * scale)
        .y1((d) => yScale(d.balance))
        .curve(curveStepAfter),
    [chartHeight, scale, xScale, yScale]
  )

  const linePath = lineGenerator(geometryChartData)
  const areaPath = areaGenerator(geometryChartData)

  const yAxisFormatter = useMemo(() => format('.3s'), [])

  const txXAxisLabels = useMemo(
    () =>
      buildTxXAxisLabels({
        blockchainHeight,
        chartHeight,
        endDate,
        showTransactionInfo,
        startDate,
        transactions,
        walletAddresses,
        xScale,
        zeroPadding
      }),
    [
      walletAddresses,
      transactions,
      startDate,
      endDate,
      xScale,
      showTransactionInfo,
      chartHeight,
      zeroPadding,
      blockchainHeight
    ]
  )

  const txInfoLabels = useMemo(
    () =>
      buildTxInfoLabels({
        chartHeight,
        chartWidth,
        effectiveBtcPrice,
        fiatCurrency,
        showAmount,
        showFiatAtTxTime,
        showFiatOnChart,
        showHistoricalFiat: historicalFiatEnabled,
        showLabel,
        transactionsMap,
        validChartData,
        xScale,
        yScale
      }),
    [
      showAmount,
      showLabel,
      validChartData,
      xScale,
      yScale,
      chartWidth,
      chartHeight,
      showFiatOnChart,
      showFiatAtTxTime,
      historicalFiatEnabled,
      effectiveBtcPrice,
      fiatCurrency,
      transactionsMap
    ]
  )

  const customFontManager = useGeistFonts()

  const gestureTransform = useDerivedValue(() =>
    viewportTransform({
      chartHeight,
      chartWidth,
      live: live.value,
      lockZoomToXAxis,
      maxBalance,
      rendered,
      timeOffset
    })
  )
  const plotTransform = useDerivedValue(() => {
    const { scaleX, scaleY, translateX, translateY } = gestureTransform.value
    return [{ translateX }, { translateY }, { scaleX }, { scaleY }]
  })
  const xAxisTransform = useDerivedValue(() => {
    const { scaleX, translateX } = gestureTransform.value
    return [{ translateX }, { scaleX }]
  })
  const yAxisTransform = useDerivedValue(() => {
    const { scaleY, translateY } = gestureTransform.value
    return [{ translateY }, { scaleY }]
  })

  const labelParagraphs = useHistoryChartLabels({
    chartWidth,
    customFontManager,
    effectiveBtcPrice,
    fiatCurrency,
    showAmount,
    showFiatAtTxTime,
    showFiatOnChart,
    showFiatPercentageChange,
    showHistoricalFiat: historicalFiatEnabled,
    showLabel,
    transactionsMap,
    txInfoLabels,
    zeroPadding
  })

  const clipPathRect = rect(0, 0, chartWidth, chartHeight)

  if (!containerSize.width || !containerSize.height) {
    return <View onLayout={handleLayout} style={styles.container} />
  }

  return (
    <GestureDetector gesture={combinedGesture}>
      <View style={styles.container} onLayout={handleLayout}>
        <Canvas
          style={{
            flex: 1,
            height: containerSize.height,
            width: containerSize.width
          }}
          pointerEvents="box-none"
        >
          <Group
            transform={[
              { translateX: margin.left },
              { translateY: margin.top }
            ]}
          >
            <Group transform={yAxisTransform}>
              <MemoizedYScaleRenderer
                customFontManager={customFontManager}
                fontStyle={FONT_STYLE}
                yScale={yScale}
                chartHeight={chartHeight}
                chartWidth={chartWidth}
                yAxisFormatter={yAxisFormatter}
                color={Colors.white}
                labelX={SATS_AXIS_LABEL_X}
                showGridLines
              />
              {showFiatAxis ? (
                <MemoizedYScaleRenderer
                  customFontManager={customFontManager}
                  fontStyle={FONT_STYLE}
                  yScale={fiatYScale}
                  chartHeight={chartHeight}
                  chartWidth={chartWidth}
                  yAxisFormatter={formatFiatAxisTick}
                  color={fiatColor}
                  labelX={chartWidth + FIAT_AXIS_LABEL_GAP}
                  showGridLines={false}
                  title={fiatCurrency}
                />
              ) : null}
            </Group>
            <Group transform={xAxisTransform}>
              <MemoizedXScaleRenderer
                customFontManager={customFontManager}
                fontStyle={FONT_STYLE}
                showTransactionInfo={showTransactionInfo}
                txXAxisLabels={txXAxisLabels}
                chartHeight={chartHeight}
                zeroPadding={zeroPadding}
              />
              <MemoizedXAxisRenderer
                customFontManager={customFontManager}
                fontStyle={FONT_STYLE}
                xScale={xScale}
                chartHeight={chartHeight}
                showTransactionInfo={showTransactionInfo}
              />
            </Group>
            <Group clip={clipPathRect}>
              <Group transform={plotTransform}>
                <MemoizedHistoryChartUtxoSeries
                  customFontManager={customFontManager}
                  fontStyle={FONT_STYLE}
                  utxoRectangleData={utxoRectangleData}
                  utxoLabels={utxoLabels}
                  showOutputField={showOutputField}
                />
                <MemoizedTransactionInfoRenderer
                  customFontManager={customFontManager}
                  fontStyle={FONT_STYLE}
                  txInfoLabels={txInfoLabels}
                  labelParagraphs={labelParagraphs}
                  showLabel={showLabel}
                  showAmount={showAmount}
                  zeroPadding={zeroPadding}
                  labelRectRef={labelRectRef}
                />
                <Path
                  path={linePath ?? ''}
                  color="white"
                  strokeWidth={2}
                  style="stroke"
                />
                {showFiatAxis ? (
                  <Path
                    path={fiatLinePath ?? ''}
                    color={fiatColor}
                    strokeWidth={2}
                    style="stroke"
                  />
                ) : null}
                <MemoizedHistoryChartAreaSeries
                  areaPath={areaPath}
                  showOutputField={showOutputField}
                />
                <MemoizedCursorRenderer
                  customFontManager={customFontManager}
                  fontStyle={FONT_STYLE}
                  cursorX={cursorX}
                  cursorY={cursorY}
                  xScale={xScale}
                  chartHeight={chartHeight}
                  zeroPadding={zeroPadding}
                />
              </Group>
            </Group>
          </Group>
        </Canvas>
      </View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'transparent',
    flex: 1
  }
})

export default memo(SSHistoryChart)
