import { format } from 'd3-format'
import { curveLinear, line } from 'd3-shape'
import { timeFormat } from 'd3-time-format'

import { getLocalPriceCloses } from '@/api/localPrices'
import { SATS_PER_BITCOIN } from '@/constants/btc'
import { PRIVACY_MASK } from '@/constants/privacy'
import { Colors } from '@/styles'
import type { Currency } from '@/types/models/Blockchain'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import type { Rectangle } from '@/types/ui/geometry'
import type {
  BalanceHistory,
  BundledClose,
  FiatChartPoint,
  FiatChartPointsParams,
  HistoryChartData,
  HistoryChartFiatLineParams,
  HistoryChartPriceClosesParams,
  TxInfoLabel,
  TxInfoLabelsParams,
  TxXAxisLabel,
  TxXAxisLabelsParams,
  UtxoGeometryParams,
  UtxoLabel,
  UtxoRectangle,
  YDomainParams
} from '@/types/ui/historyChart'
import { isHistoricalFiatAvailable, satsToFiat } from '@/utils/fiat'
import { formatFiatPrice, formatNumber } from '@/utils/format'
import { isOverlapping } from '@/utils/geometry'

const formatAxisDay = timeFormat('%b %d')
const formatAxisDayTime = timeFormat('%b %d %H:%M')
const formatAxisYear = timeFormat('%Y')

function isYearStart(date: Date) {
  return (
    date.getMonth() === 0 &&
    date.getDate() === 1 &&
    date.getHours() === 0 &&
    date.getMinutes() === 0
  )
}

/**
 * Time axis label. Multi-year spans tick on year boundaries, which would all
 * read "Jan 01", so those show the year; ticks sharing a day add the time.
 */
export function formatTimeAxisTick(tick: Date, previousTick?: Date): string {
  if (isYearStart(tick)) {
    return formatAxisYear(tick)
  }
  const day = formatAxisDay(tick)
  if (previousTick && formatAxisDay(previousTick) === day) {
    return formatAxisDayTime(tick)
  }
  return day
}

export function hexToRgba(hex: string, opacity: number): string {
  const r = Number.parseInt(hex.slice(1, 3), 16)
  const g = Number.parseInt(hex.slice(3, 5), 16)
  const b = Number.parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${opacity})`
}

export function buildTransactionsMap(
  transactions: Transaction[]
): Map<string, Transaction> {
  const map = new Map<string, Transaction>()
  for (const t of transactions) {
    map.set(t.id, t)
  }
  return map
}

export function buildWalletAddresses(
  transactions: Transaction[],
  utxos: Utxo[]
): Set<string> {
  const addresses = new Set<string>()
  const transactionsMap = buildTransactionsMap(transactions)
  for (const val of utxos) {
    addresses.add(val.addressTo ?? '')
  }
  for (const t of transactions.filter((t) => t.type === 'send')) {
    for (const input of t.vin ?? []) {
      addresses.add(
        transactionsMap
          .get(input?.previousOutput?.txid ?? '')
          ?.vout?.at(input?.previousOutput?.vout ?? 0)?.address ?? ''
      )
    }
  }
  addresses.delete('')
  return addresses
}

export function buildChartData(
  transactions: Transaction[],
  currentDate: Date
): HistoryChartData[] {
  let sum = 0
  return transactions.map((transaction) => {
    const amount =
      transaction.type === 'receive'
        ? (transaction?.received ?? 0)
        : (transaction?.received ?? 0) - (transaction?.sent ?? 0)
    sum += amount
    return {
      amount,
      balance: sum,
      date: new Date(transaction?.timestamp ?? currentDate),
      id: transaction.id,
      memo: transaction.branta?.name || transaction.label || '',
      type: transaction.type ?? 'receive'
    }
  })
}

export function earliestChartDate(chartData: HistoryChartData[]): Date {
  let earliest = chartData[0].date
  for (const point of chartData) {
    if (point.date < earliest) {
      earliest = point.date
    }
  }
  return earliest
}

export function buildBalanceHistory(
  transactions: Transaction[],
  walletAddresses: Set<string>
): BalanceHistory {
  const history: BalanceHistory = new Map()
  const pendingDeleteBalances = new Set<string>()
  for (const [index, t] of transactions.entries()) {
    const currentBalances = new Map<string, Utxo>()
    for (const [key, value] of history.get(index - 1) ?? []) {
      currentBalances.set(key, { ...value })
    }
    if (t.type === 'receive') {
      for (const [outIdx, out] of t.vout.entries()) {
        if (walletAddresses.has(out.address)) {
          const outName = `${t.id}::${outIdx}`
          currentBalances.set(outName, {
            addressTo: out.address,
            keychain: 'internal',
            label: '',
            txid: t.id,
            value: out.value,
            vout: outIdx
          })
        }
      }
    } else if (t.type === 'send') {
      for (const input of t.vin ?? []) {
        const inputName = `${input.previousOutput.txid}::${input.previousOutput.vout}`
        if (currentBalances.has(inputName)) {
          currentBalances.delete(inputName)
        } else {
          pendingDeleteBalances.add(inputName)
        }
      }
      for (const [outIdx, out] of (t.vout ?? []).entries()) {
        if (walletAddresses.has(out.address)) {
          const outName = `${t.id}::${outIdx}`
          currentBalances.set(outName, {
            addressTo: out.address,
            keychain: 'internal',
            label: '',
            txid: t.id,
            value: out.value,
            vout: outIdx
          })
        }
      }
    }
    history.set(index, currentBalances)
  }
  for (const value of pendingDeleteBalances) {
    for (const [, historyBalance] of history.entries()) {
      if (historyBalance.has(value)) {
        historyBalance.delete(value)
      }
    }
    pendingDeleteBalances.delete(value)
  }
  return history
}

export function computeValidChartData(
  chartData: HistoryChartData[],
  startDate: Date,
  endDate: Date,
  currentDate: Date,
  lockZoomToXAxis: boolean
): [number, HistoryChartData[]] {
  const startBalance =
    chartData.findLast((d) => d.date < startDate)?.balance ?? 0
  const validData = chartData.filter(
    (d) => d.date >= startDate && d.date <= endDate
  )
  const maxBalance = Math.max(
    ...(lockZoomToXAxis
      ? validData.map((d) => d.balance)
      : chartData.map((d) => d.balance)),
    startBalance,
    1
  )
  validData.unshift({
    amount: 0,
    balance: startBalance,
    date: startDate,
    id: '',
    memo: '',
    type: 'end'
  })
  if (endDate.getTime() <= currentDate.getTime()) {
    validData.push({
      amount: 0,
      balance: validData.at(-1)?.balance ?? 0,
      date: endDate,
      id: '',
      memo: '',
      type: 'end'
    })
  } else {
    validData.push({
      amount: 0,
      balance: validData.at(-1)?.balance ?? 0,
      date: currentDate,
      id: '',
      memo: '',
      type: 'end'
    })
  }
  return [maxBalance, validData]
}

export function buildUtxoRectangles({
  balanceHistory,
  transactions,
  xScale,
  yScale,
  minX,
  maxX,
  currentDate
}: UtxoGeometryParams): UtxoRectangle[] {
  return [...balanceHistory.entries()]
    .flatMap(([index, balances]) => {
      const x1 = xScale(
        new Date(transactions.at(index)?.timestamp ?? currentDate)
      )
      const x2 = xScale(
        index === transactions.length - 1
          ? currentDate
          : new Date(transactions.at(index + 1)?.timestamp ?? currentDate)
      )
      if (x2 < minX || x1 >= maxX) {
        return []
      }
      let totalBalance = 0
      return [...balances.entries()].map(([, utxo]) => {
        const y1 = yScale(totalBalance)
        const y2 = yScale(totalBalance + utxo.value)
        let gradientType = 0
        totalBalance += utxo.value
        if (
          transactions.at(index + 1) !== undefined &&
          transactions.at(index + 1)?.type === 'send'
        ) {
          const result = transactions
            .at(index + 1)
            ?.vin.find(
              (input) =>
                input.previousOutput.txid === utxo.txid &&
                input.previousOutput.vout === utxo.vout
            )
          if (result !== undefined) {
            gradientType = 1
          }
        }
        if (utxo.txid === transactions.at(index)?.id) {
          gradientType = gradientType === 1 ? 2 : -1
        }
        return {
          gradientType,
          utxo,
          x1,
          x2,
          y1,
          y2
        }
      })
    })
    .filter((v) => v !== undefined)
}

export function buildUtxoLabels({
  balanceHistory,
  transactions,
  xScale,
  yScale,
  minX,
  maxX,
  currentDate
}: UtxoGeometryParams): UtxoLabel[] {
  const result: UtxoLabel[] = []
  for (const [index, balances] of balanceHistory.entries()) {
    const x1 = xScale(
      new Date(transactions.at(index)?.timestamp ?? currentDate)
    )
    const x2 = xScale(
      index === transactions.length - 1
        ? currentDate
        : new Date(transactions.at(index + 1)?.timestamp ?? currentDate)
    )
    if (x2 < minX || x1 >= maxX) {
      continue
    }
    let totalBalance = 0
    for (const [, utxo] of balances.entries()) {
      const y1 = yScale(totalBalance)
      const y2 = yScale(totalBalance + utxo.value)
      totalBalance += utxo.value
      if (utxo.txid === transactions.at(index)?.id) {
        result.push({
          utxo,
          x1,
          x2,
          y1,
          y2
        })
      }
    }
  }
  return result
}

export function buildTxXAxisLabels({
  transactions,
  walletAddresses,
  xScale,
  startDate,
  endDate,
  chartHeight,
  zeroPadding,
  blockchainHeight,
  privacyMode,
  showTransactionInfo
}: TxXAxisLabelsParams): TxXAxisLabel[] {
  if (!showTransactionInfo) {
    return []
  }
  const numberCommaFormatter = format(',')
  const xScaleTransactions = transactions
    .map((t, index) => ({ ...t, index }))
    .filter(
      (t) =>
        new Date(t?.timestamp ?? 0) >= startDate &&
        new Date(t?.timestamp ?? 0) <= endDate
    )
  const { length } = xScaleTransactions
  const xAxisLabels = xScaleTransactions.map((t) => {
    const amount = t.type === 'receive' ? t.received : t.received - t.sent
    const numberOfInput = t.vin?.length ?? 0
    const numberOfOutput = t.vout?.length ?? 0
    const hasChange =
      t.type === 'send' &&
      t.vout.some((out) => walletAddresses.has(out.address))
    const confirmationsCount =
      blockchainHeight && t.blockHeight
        ? blockchainHeight - t.blockHeight + 1
        : undefined
    const confirmations =
      confirmationsCount !== undefined
        ? confirmationsCount <= 0
          ? '0 confs'
          : `${numberCommaFormatter(confirmationsCount)} confs`
        : undefined
    const amountString = `${amount >= 0 ? '+' : ''}${formatNumber(
      amount,
      0,
      zeroPadding
    )}`
    return {
      amountString: privacyMode ? PRIVACY_MASK : amountString,
      confirmations,
      fee: privacyMode ? undefined : t.fee,
      hasChange,
      index: t.index,
      label: privacyMode ? undefined : t.label,
      numberOfInput,
      numberOfOutput,
      textColor: '',
      type: t.type,
      x: xScale(new Date(t.timestamp ?? new Date()))
    }
  })
  const boundaryBoxes: Record<string, Rectangle> = {}
  for (const t of xAxisLabels) {
    boundaryBoxes[t.index] = {
      bottom: chartHeight + 50,
      height: 50,
      left: t.x,
      right: 60 + t.x,
      top: chartHeight,
      width: 60
    }
  }
  const visible: Record<string, boolean> = {}
  for (let i = 0; i < length; i += 1) {
    visible[xScaleTransactions[i].index] = true
  }
  for (let i = 0; i < length - 1; i += 1) {
    if (
      boundaryBoxes[xScaleTransactions[i].index] !== undefined &&
      boundaryBoxes[xScaleTransactions[i + 1].index] !== undefined &&
      isOverlapping(
        boundaryBoxes[xScaleTransactions[i].index],
        boundaryBoxes[xScaleTransactions[i + 1].index]
      )
    ) {
      visible[xScaleTransactions[i].index] = false
    }
  }
  return xAxisLabels.map((x) => ({
    ...x,
    textColor: visible[x.index] ? 'white' : 'transparent'
  }))
}

function maskTxInfoLabel(label: TxInfoLabel): TxInfoLabel {
  return {
    ...label,
    amount: undefined,
    fiatValue: undefined,
    historicalFiatValue: undefined,
    memo: PRIVACY_MASK
  }
}

export function buildTxInfoLabels({
  validChartData,
  transactionsMap,
  xScale,
  yScale,
  chartWidth,
  chartHeight,
  privacyMode,
  showAmount,
  showLabel,
  showFiatOnChart,
  showFiatAtTxTime,
  showHistoricalFiat,
  effectiveBtcPrice,
  fiatCurrency
}: TxInfoLabelsParams): TxInfoLabel[] {
  if (!showAmount && !showLabel) {
    return []
  }
  const initialLabels: TxInfoLabel[] = []

  for (const d of validChartData) {
    if (d.type === 'end') {
      continue
    }
    const x = Math.round(xScale(d.date) + (d.type === 'receive' ? -5 : +5))
    const y = Math.round(yScale(d.balance) - 5)
    if (x < 0 || x > chartWidth || y < 0 || y > chartHeight) {
      continue
    }
    if (showLabel && d.memo) {
      const index = `${d.date.getTime().toString()}${d.balance.toString()}L`
      const width = 40
      const height = 10
      const left = Math.round(d.type === 'receive' ? x - width : x)
      const right = Math.round(d.type === 'receive' ? x : x + width)
      const bottom = y
      const top = y - height
      initialLabels.push({
        boundBox: {
          bottom: bottom + (showAmount ? -15 : 0),
          height,
          left,
          right,
          top: top + (showAmount ? -15 : 0),
          width
        },
        id: d.id,
        index,
        memo: d.memo,
        type: d.type,
        x,
        y: y + (showAmount ? -15 : 0)
      })
    }
    if (showAmount) {
      const index = `${d.date.getTime().toString()}${d.balance.toString()}A`
      const width = 40
      const height = 10
      const left = Math.round(d.type === 'receive' ? x - width : x)
      const right = Math.round(d.type === 'receive' ? x : x + width)
      const bottom = y
      const top = y - height
      const transaction = transactionsMap.get(d.id)
      const historicalPrice =
        showFiatAtTxTime &&
        showHistoricalFiat &&
        transaction?.prices &&
        transaction.prices[fiatCurrency]
          ? transaction.prices[fiatCurrency]
          : undefined
      const historicalFiatValue =
        historicalPrice && d.amount !== undefined
          ? Number.parseFloat(formatFiatPrice(d.amount, historicalPrice))
          : undefined

      initialLabels.push({
        amount: d.amount,
        boundBox: {
          bottom:
            showFiatOnChart && effectiveBtcPrice > 0 ? bottom - 10 : bottom,
          height:
            showFiatOnChart && effectiveBtcPrice > 0
              ? height + (showFiatAtTxTime && historicalFiatValue ? 12 : 12)
              : height,
          left,
          right,
          top: showFiatOnChart && effectiveBtcPrice > 0 ? top - 10 : top,
          width
        },
        fiatValue:
          showFiatOnChart && effectiveBtcPrice > 0 && d.amount !== undefined
            ? satsToFiat(d.amount, effectiveBtcPrice, true)
            : undefined,
        historicalFiatValue,
        id: d.id,
        index,
        type: d.type,
        x,
        y: showFiatOnChart && effectiveBtcPrice > 0 ? y - 10 : y
      })
    }
  }

  for (let i = 0; i < initialLabels.length - 1; i += 1) {
    const boundBoxA = initialLabels[i].boundBox
    if (!boundBoxA) {
      continue
    }
    for (let j = i + 1; j < initialLabels.length; j += 1) {
      const boundBoxB = initialLabels[j].boundBox
      if (boundBoxB && isOverlapping(boundBoxA, boundBoxB)) {
        initialLabels[j].y -= 30
        const labelBoundBox = initialLabels[j].boundBox
        if (labelBoundBox) {
          labelBoundBox.top -= 30
          labelBoundBox.bottom -= 30
        }
      }
    }
  }
  return privacyMode ? initialLabels.map(maskTxInfoLabel) : initialLabels
}

export const HISTORY_CHART_Y_HEADROOM = 1.2
const HISTORY_CHART_MARGIN = { bottom: 80, left: 40, right: 10, top: 30 }
const FIAT_AXIS_RIGHT_MARGIN = 52
export const SATS_AXIS_LABEL_X = -30
export const FIAT_AXIS_LABEL_GAP = 4
const FIAT_AXIS_SI_PREFIX_MIN = 1000

const formatFiatAxisPlain = format('~r')
const formatFiatAxisWithSiPrefix = format('.3~s')

export const formatSatsAxisTick = format('.3s')

/** Axis label while privacy mode hides what the wallet holds. */
export function maskAxisTick() {
  return PRIVACY_MASK
}

export function formatFiatAxisTick(value: number) {
  if (Math.abs(value) < FIAT_AXIS_SI_PREFIX_MIN) {
    return formatFiatAxisPlain(value)
  }
  return formatFiatAxisWithSiPrefix(value)
}

const FIAT_SERIES_COLOR: Record<Currency, string> = {
  AUD: Colors.mutedGreen,
  CAD: Colors.mutedRed,
  CHF: Colors.mutedRed,
  EUR: Colors.mutedCyan,
  GBP: Colors.mutedRed,
  JPY: Colors.mutedRed,
  USD: Colors.mutedGreen
}

export function fiatSeriesColor(currency: Currency) {
  return FIAT_SERIES_COLOR[currency]
}

function balanceMarkedToClose(balance: number, price: number) {
  return (balance * price) / SATS_PER_BITCOIN
}

export function buildFiatChartPoints({
  chartData,
  closes,
  endDate,
  startDate
}: FiatChartPointsParams): FiatChartPoint[] {
  const ordered = chartData.toSorted(
    (left, right) => left.date.getTime() - right.date.getTime()
  )
  const orderedCloses = closes.toSorted((left, right) => left.time - right.time)
  const start = startDate.getTime()
  const end = endDate.getTime()
  const points: FiatChartPoint[] = []
  let balance = 0
  let transactionIndex = 0

  for (const close of orderedCloses) {
    const time = close.time * 1000
    if (time < start) {
      continue
    }
    if (time > end) {
      break
    }
    while (
      transactionIndex < ordered.length &&
      ordered[transactionIndex].date.getTime() <= time
    ) {
      balance = ordered[transactionIndex].balance
      transactionIndex += 1
    }
    points.push({
      date: new Date(time),
      value:
        close.price === null ? null : balanceMarkedToClose(balance, close.price)
    })
  }
  return points
}

/** Keeps the closes just outside the window so the line reaches both edges. */
export function fiatPointsInWindow(
  series: FiatChartPoint[],
  startDate: Date,
  endDate: Date
) {
  const firstIndex = Math.max(
    series.findLastIndex((point) => point.date < startDate),
    0
  )
  const afterIndex = series.findIndex((point) => point.date > endDate)
  return series.slice(
    firstIndex,
    afterIndex === -1 ? series.length : afterIndex + 1
  )
}

export function maxFiatValue(values: Iterable<number | null>) {
  return Math.max(0, ...Array.from(values, (value) => value ?? 0))
}

export function fiatDomainMax({
  fiatChartPoints,
  lockZoomToXAxis,
  seriesMax
}: {
  fiatChartPoints: FiatChartPoint[]
  lockZoomToXAxis: boolean
  seriesMax: number
}) {
  if (!lockZoomToXAxis) {
    return seriesMax
  }
  const windowMax = maxFiatValue(fiatChartPoints.map((point) => point.value))
  if (windowMax > 0) {
    return windowMax
  }
  return seriesMax
}

export function satsYDomain({
  lockZoomToXAxis,
  maxBalance,
  scale,
  startY
}: YDomainParams): [number, number] {
  'worklet'
  const span = maxBalance * HISTORY_CHART_Y_HEADROOM
  if (lockZoomToXAxis) {
    return [0, span]
  }
  return [startY, startY + span / scale]
}

export function fiatYDomain({
  lockZoomToXAxis,
  maxBalance,
  maxFiat,
  scale,
  startY
}: YDomainParams & { maxFiat: number }): [number, number] {
  const fiatSpan = maxFiat * HISTORY_CHART_Y_HEADROOM
  if (lockZoomToXAxis) {
    return [0, fiatSpan]
  }
  const satsSpan = maxBalance * HISTORY_CHART_Y_HEADROOM
  const fiatStart = (startY / satsSpan) * fiatSpan
  return [fiatStart, fiatStart + fiatSpan / scale]
}

export function buildFiatLinePath(
  series: FiatChartPoint[],
  x: (date: Date) => number,
  y: (value: number) => number
) {
  const generator = line<FiatChartPoint>()
    .defined((point) => point.value !== null)
    .x((point) => x(point.date))
    .y((point) => y(point.value ?? 0))
    .curve(curveLinear)
  return generator(series)
}

export function historyChartMargin(showFiatAxis: boolean) {
  if (!showFiatAxis) {
    return HISTORY_CHART_MARGIN
  }
  return { ...HISTORY_CHART_MARGIN, right: FIAT_AXIS_RIGHT_MARGIN }
}

const NO_PRICE_CLOSES: BundledClose[] = []

export function isHistoryChartFiatLineShown({
  fiatEnabled,
  historicalFiatEnabled,
  showHistoricalFiatLine
}: HistoryChartFiatLineParams) {
  return (
    showHistoricalFiatLine &&
    isHistoricalFiatAvailable({
      fetchCurrentPrices: fiatEnabled,
      fetchHistoricalPrices: historicalFiatEnabled
    })
  )
}

export function historyChartPriceCloses({
  fiatCurrency,
  ...fiatLine
}: HistoryChartPriceClosesParams) {
  if (!isHistoryChartFiatLineShown(fiatLine)) {
    return NO_PRICE_CLOSES
  }
  return getLocalPriceCloses(fiatCurrency)
}
