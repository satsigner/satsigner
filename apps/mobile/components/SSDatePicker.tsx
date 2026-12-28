import { LinearGradient } from 'expo-linear-gradient'
import React, { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View
} from 'react-native'
import type { DimensionValue, ScrollViewInstance } from 'react-native'

import { useMountEffect } from '@/hooks/useMountEffect'
import { t } from '@/locales'
import { geistRegular } from '@/styles/typography'
import { clamp } from '@/utils/worklet'

import SSPressable from './SSPressable'

const MONTH_KEYS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec'
] as const

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

type DateBlockProps = {
  digits: number[]
  value: number
  type: string
  height: number
  fontSize?: number
  textColor?: string
  markColor?: string
  markHeight?: number
  markWidth?: DimensionValue
  fadeColor?: string
  formatter?: (value: number) => string
  renderItem?: (
    value: number,
    textStyle: { color: string; fontSize: number; lineHeight: number }
  ) => React.ReactNode

  onChange(type: string, digit: number): void
  onDragStart?: () => void
}

type SSDatePickerProps = {
  value: Date | null | undefined
  height?: number
  width?: DimensionValue
  fontSize?: number
  textColor?: string
  startYear?: number
  endYear?: number
  markColor?: string
  markHeight?: number
  markWidth?: DimensionValue
  fadeColor?: string
  format?: string
  // Dates after today snap back to today unless the caller opts in.
  allowFuture?: boolean

  onChange(value: Date): void
  onDragStart?: () => void
}

const getDaysInMonth = (month: number, year: number) =>
  new Date(year, month, 0).getDate()

function SSDatePicker({
  value,
  onChange,
  onDragStart,
  height,
  width,
  fontSize,
  textColor,
  startYear,
  endYear,
  markColor,
  markHeight,
  markWidth,
  fadeColor,
  format,
  allowFuture = false
}: SSDatePickerProps) {
  const { height: windowHeight } = useWindowDimensions()
  const [days, setDays] = useState<number[]>([])
  const [months, setMonths] = useState<number[]>([])
  const [years, setYears] = useState<number[]>([])
  const [selectedYear, setSelectedYear] = useState<number>(() =>
    (value ?? new Date()).getFullYear()
  )
  const [selectedMonth, setSelectedMonth] = useState<number>(
    () => (value ?? new Date()).getMonth() + 1
  )

  useMountEffect(() => {
    const end = endYear || new Date().getFullYear()
    const start = !startYear || startYear > end ? end - 100 : startYear

    setDays(Array.from({ length: 31 }, (_, index) => index + 1))
    setMonths(Array.from({ length: 12 }, (_, index) => index + 1))
    setYears(
      Array.from({ length: end - start + 1 }, (_, index) => start + index)
    )
  })

  const pickerHeight: number = Math.round(height || windowHeight / 3.5)
  const pickerWidth: DimensionValue = width || '100%'

  const unexpectedDate: Date = new Date(years[0], 0, 1)
  const date = new Date(value || unexpectedDate)

  const changeHandle = (type: string, digit: number): void => {
    const newDate = new Date(date)

    switch (type) {
      case 'day': {
        newDate.setDate(digit)
        break
      }
      case 'month': {
        setSelectedMonth(digit)
        newDate.setMonth(digit - 1)
        break
      }
      case 'year': {
        setSelectedYear(digit)
        newDate.setFullYear(digit)
        break
      }
      default: {
        break
      }
    }

    const now = new Date()
    if (!allowFuture && newDate > now) {
      onChange(now)
    } else {
      onChange(newDate)
    }
  }

  const formatMonth = (m: number) => t(`date.${MONTH_KEYS[m - 1]}`)
  const renderDayItem = (
    d: number,
    textStyle: { color: string; fontSize: number; lineHeight: number }
  ) => (
    <>
      <Text
        style={[
          styles.digit,
          textStyle,
          { opacity: 0.35, textAlign: 'left', width: 44 }
        ]}
      >
        {t(
          `date.${DAY_KEYS[new Date(selectedYear, selectedMonth - 1, d).getDay()]}`
        )}
      </Text>
      <Text
        style={[styles.digit, textStyle, { textAlign: 'right', width: 28 }]}
      >
        {d}
      </Text>
    </>
  )

  const getOrder = () => {
    const now = new Date()
    const capsAtThisYear = !allowFuture && selectedYear === now.getFullYear()
    const capsAtThisMonth =
      capsAtThisYear && selectedMonth === now.getMonth() + 1

    const maxMonth = capsAtThisYear ? now.getMonth() + 1 : 12
    const maxDay = capsAtThisMonth
      ? now.getDate()
      : getDaysInMonth(selectedMonth, selectedYear)

    const filteredMonths = months.filter((m) => m <= maxMonth)
    const filteredDays = days.filter((d) => d <= maxDay)

    return (format || 'dd-mm-yyyy').split('-').map((type, index) => {
      switch (type) {
        case 'dd': {
          return {
            digits: filteredDays,
            formatter: undefined,
            name: 'day',
            renderItem: renderDayItem,
            value: date.getDate()
          }
        }
        case 'mm': {
          return {
            digits: filteredMonths,
            formatter: formatMonth,
            name: 'month',
            renderItem: undefined,
            value: selectedMonth
          }
        }
        case 'yyyy': {
          return {
            digits: years,
            formatter: undefined,
            name: 'year',
            renderItem: undefined,
            value: selectedYear
          }
        }
        default: {
          const colName = ['day', 'month', 'year'][index]
          return {
            digits: [filteredDays, filteredMonths, years][index],
            formatter: colName === 'month' ? formatMonth : undefined,
            name: colName,
            renderItem: colName === 'day' ? renderDayItem : undefined,
            value: [date.getDate(), selectedMonth, selectedYear][index]
          }
        }
      }
    })
  }

  return (
    <View style={[styles.picker, { height: pickerHeight, width: pickerWidth }]}>
      {getOrder().map((el, index) => (
        <DateBlock
          digits={el.digits}
          value={el.value}
          onChange={changeHandle}
          onDragStart={onDragStart}
          formatter={el.formatter}
          renderItem={el.renderItem}
          height={pickerHeight}
          fontSize={fontSize}
          textColor={textColor}
          markColor={markColor}
          markHeight={markHeight}
          markWidth={markWidth}
          fadeColor={fadeColor}
          type={el.name}
          key={index}
        />
      ))}
    </View>
  )
}

function DateBlock({
  value,
  digits,
  type,
  onChange,
  onDragStart,
  formatter,
  renderItem,
  height,
  fontSize,
  textColor,
  markColor,
  markHeight,
  markWidth,
  fadeColor
}: DateBlockProps) {
  const dHeight: number = Math.round(height / 4)

  const mHeight: number = markHeight || Math.min(dHeight, 65)
  const mWidth: DimensionValue = markWidth || '70%'

  const offsets = digits.map((_: number, index: number) => index * dHeight)

  const fadeFilled: string = hex2rgba(fadeColor || '#ffffff', 1)
  const fadeMid: string = hex2rgba(fadeColor || '#ffffff', 0.82)
  const fadeTransparent: string = hex2rgba(fadeColor || '#ffffff', 0)

  const scrollRef = useRef<ScrollViewInstance>(null)
  // Programmatic scrolls also end in onMomentumScrollEnd, and the one that
  // shows `value` after mount must not report a date the user never picked.
  // Only that landing is skipped: a mouse wheel scrolls without any drag.
  const snapTargetIndexRef = useRef<number | null>(null)

  const snapScrollToIndex = (index: number) => {
    snapTargetIndexRef.current = index
    scrollRef?.current?.scrollTo({ animated: true, y: dHeight * index })
  }

  const handleScrollBeginDrag = () => {
    snapTargetIndexRef.current = null
    onDragStart?.()
  }

  const [firstDigit] = digits
  const snapScrollToValue = useEffectEvent(() => {
    // The scroll stops at the last digit, so a value past it lands there too.
    snapScrollToIndex(clamp(value - firstDigit, 0, digits.length - 1))
  })

  useEffect(() => {
    const timer = setTimeout(() => snapScrollToValue(), 0)
    return () => clearTimeout(timer)
  }, [firstDigit])

  const handleMomentumScrollEnd = ({
    nativeEvent
  }: {
    nativeEvent: { contentOffset: { y: number } }
  }) => {
    const index = Math.round(nativeEvent.contentOffset.y / dHeight)
    if (index === snapTargetIndexRef.current) {
      return
    }
    snapTargetIndexRef.current = null
    onChange(type, firstDigit + index)
  }

  return (
    <View style={styles.block}>
      <View
        style={[
          styles.mark,
          {
            backgroundColor: markColor || 'rgba(0, 0, 0, 0.05)',
            height: mHeight,
            top: (height - mHeight) / 2,
            width: mWidth
          }
        ]}
      />
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        snapToOffsets={offsets}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={0}
        nestedScrollEnabled
        onScrollBeginDrag={handleScrollBeginDrag}
        onMomentumScrollEnd={handleMomentumScrollEnd}
      >
        {digits.map((value: number, index: number) => {
          const textStyle = {
            color: textColor || '#000000',
            fontSize: fontSize || 22,
            lineHeight: dHeight
          }
          const containerStyle = {
            height: dHeight,
            marginBottom:
              index === digits.length - 1 ? height / 2 - dHeight / 2 : 0,
            marginTop: index === 0 ? height / 2 - dHeight / 2 : 0
          }
          return (
            <SSPressable
              key={index}
              onPress={() => {
                onChange(type, digits[index])
                snapScrollToIndex(index)
              }}
            >
              {renderItem ? (
                <View style={[styles.digitRow, containerStyle]}>
                  {renderItem(value, textStyle)}
                </View>
              ) : (
                <Text style={[styles.digit, textStyle, containerStyle]}>
                  {formatter ? formatter(value) : value}
                </Text>
              )}
            </SSPressable>
          )
        })}
      </ScrollView>
      <LinearGradient
        style={[styles.gradient, { bottom: 0, height: height / 3 }]}
        colors={[fadeTransparent, fadeMid, fadeFilled]}
        locations={[0, 0.35, 1]}
        pointerEvents="none"
      />
      <LinearGradient
        style={[styles.gradient, { height: height / 3, top: 0 }]}
        colors={[fadeFilled, fadeMid, fadeTransparent]}
        locations={[0, 0.65, 1]}
        pointerEvents="none"
      />
    </View>
  )
}

const hex2rgba = (hex: string, alpha: number): string => {
  const cleanHex = hex.replace('#', '')

  const r: number = Number.parseInt(
    cleanHex.length === 3
      ? cleanHex.slice(0, 1).repeat(2)
      : cleanHex.slice(0, 2),
    16
  )
  const g: number = Number.parseInt(
    cleanHex.length === 3
      ? cleanHex.slice(1, 2).repeat(2)
      : cleanHex.slice(2, 4),
    16
  )
  const b: number = Number.parseInt(
    cleanHex.length === 3
      ? cleanHex.slice(2, 3).repeat(2)
      : cleanHex.slice(4, 6),
    16
  )

  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const styles = StyleSheet.create({
  block: {
    alignItems: 'center',
    flex: 1,
    height: '100%',
    justifyContent: 'center'
  },
  digit: {
    fontFamily: geistRegular,
    fontSize: 20,
    textAlign: 'center'
  },
  digitRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    width: '100%'
  },
  gradient: {
    position: 'absolute',
    width: '100%'
  },
  mark: {
    borderRadius: 10,
    position: 'absolute'
  },
  picker: {
    flexDirection: 'row',
    width: '100%'
  },
  scroll: {
    width: '100%'
  }
})

export default SSDatePicker
