import { Stack, useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ScrollView, StyleSheet } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming
} from 'react-native-reanimated'

import SSButton from '@/components/SSButton'
import SSCurrencyInput from '@/components/SSCurrencyInput'
import SSDatePicker from '@/components/SSDatePicker'
import SSText from '@/components/SSText'
import { SATS_PER_BITCOIN } from '@/constants/btc'
import { MS_PER_SECOND } from '@/constants/time'
import { useNow } from '@/hooks/useNow'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { isAutoConnection } from '@/store/blockchain'
import { usePriceStore } from '@/store/price'
import { Colors, Layout, Sizes } from '@/styles'
import { transparent } from '@/styles/colors'
import { isToday } from '@/utils/date'
import { formatBtc, formatLargeNumber } from '@/utils/format'
import { resolvePricesAt } from '@/utils/resolveHistoricalPrices'

const MUTED_OPACITY = 0.35
const MUTE_DURATION = 150
const MUTE_STAGGER = 40
const UNMUTE_DURATION = 200
const UNMUTE_STAGGER = 60
const DATE_PICKER_START_YEAR = 2011
const DATE_PICKER_HEIGHT = 160
const DATE_PICKER_MARK_HEIGHT = 46
const WRITTEN_NUMBER_HEIGHT = 20
const WRITTEN_NUMBER_DURATION = 180

type CurrencyKey =
  | 'sats'
  | 'bitcoin'
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'CAD'
  | 'CHF'
  | 'JPY'

type PricesMap = ReturnType<typeof usePriceStore.getState>['prices']

/**
 * Currency to keep fixed when prices change. Falls back to bitcoin when the
 * anchored fiat currency has no price, so the other values don't drop to 0.
 */
function getAnchorKey(key: CurrencyKey, priceMap: PricesMap): CurrencyKey {
  if (key === 'sats' || key === 'bitcoin' || priceMap[key]) {
    return key
  }
  return 'bitcoin'
}

function ConverterHeader() {
  return (
    <SSText uppercase style={styles.headerTitle}>
      {t('navigation.item.currency')}
    </SSText>
  )
}

export default function Converter() {
  const hasInitializedRef = useRef(false)
  const priceRequestIdRef = useRef(0)

  const [date, setDate] = useState(new Date())
  const dateRef = useRef(date)
  const nowMs = useNow()
  const [pickerKey, setPickerKey] = useState(0)
  const [lastChangeKey, setLastChangedKey] = useState<CurrencyKey>('bitcoin')
  const [showWrittenNumbers, setShowWrittenNumbers] = useState(false)
  const [useEuropeanScale, setUseEuropeanScale] = useState(false)
  const [currencyValues, setCurrencyValues] = useState({
    CAD: 0,
    CHF: 0,
    EUR: 0,
    GBP: 0,
    JPY: 0,
    USD: 0,
    bitcoin: 0,
    sats: 0
  })

  // Prices at the picked date; null falls back to the current prices.
  const datePricesRef = useRef<PricesMap | null>(null)
  const lastChangeKeyRef = useRef(lastChangeKey)
  const currencyValuesRef = useRef(currencyValues)

  const writtenNumberH = useSharedValue(0)
  const writtenNumberAnimStyle = useAnimatedStyle(() => ({
    height: writtenNumberH.get(),
    overflow: 'hidden'
  }))

  const op0 = useSharedValue(1)
  const op1 = useSharedValue(1)
  const op2 = useSharedValue(1)
  const op3 = useSharedValue(1)
  const op4 = useSharedValue(1)

  const animStyle0 = useAnimatedStyle(() => ({ opacity: op0.get() }))
  const animStyle1 = useAnimatedStyle(() => ({ opacity: op1.get() }))
  const animStyle2 = useAnimatedStyle(() => ({ opacity: op2.get() }))
  const animStyle3 = useAnimatedStyle(() => ({ opacity: op3.get() }))
  const animStyle4 = useAnimatedStyle(() => ({ opacity: op4.get() }))

  function animateLoading(loading: boolean) {
    if (loading) {
      op0.set(withTiming(MUTED_OPACITY, { duration: MUTE_DURATION }))
      op1.set(
        withDelay(
          MUTE_STAGGER * 1,
          withTiming(MUTED_OPACITY, { duration: MUTE_DURATION })
        )
      )
      op2.set(
        withDelay(
          MUTE_STAGGER * 2,
          withTiming(MUTED_OPACITY, { duration: MUTE_DURATION })
        )
      )
      op3.set(
        withDelay(
          MUTE_STAGGER * 3,
          withTiming(MUTED_OPACITY, { duration: MUTE_DURATION })
        )
      )
      op4.set(
        withDelay(
          MUTE_STAGGER * 4,
          withTiming(MUTED_OPACITY, { duration: MUTE_DURATION })
        )
      )
      return
    }

    op0.set(withTiming(1, { duration: UNMUTE_DURATION }))
    op1.set(
      withDelay(
        UNMUTE_STAGGER * 1,
        withTiming(1, { duration: UNMUTE_DURATION })
      )
    )
    op2.set(
      withDelay(
        UNMUTE_STAGGER * 2,
        withTiming(1, { duration: UNMUTE_DURATION })
      )
    )
    op3.set(
      withDelay(
        UNMUTE_STAGGER * 3,
        withTiming(1, { duration: UNMUTE_DURATION })
      )
    )
    op4.set(
      withDelay(
        UNMUTE_STAGGER * 4,
        withTiming(1, { duration: UNMUTE_DURATION })
      )
    )
  }

  function getBitcoinValue(
    key: CurrencyKey,
    value: number,
    priceMap: PricesMap
  ): number {
    if (key === 'sats') {
      return value / SATS_PER_BITCOIN
    }
    if (key === 'bitcoin') {
      return value
    }
    const price = priceMap[key]
    return price ? value / price : 0
  }

  function getActivePrices() {
    return datePricesRef.current ?? usePriceStore.getState().prices
  }

  function applyAnchoredValues(key: CurrencyKey, anchoredValue: number) {
    const priceMap = getActivePrices()
    const btc = getBitcoinValue(key, anchoredValue, priceMap)
    const nextValues = {
      CAD: (priceMap.CAD || 0) * btc,
      CHF: (priceMap.CHF || 0) * btc,
      EUR: (priceMap.EUR || 0) * btc,
      GBP: (priceMap.GBP || 0) * btc,
      JPY: (priceMap.JPY || 0) * btc,
      USD: (priceMap.USD || 0) * btc,
      bitcoin: btc,
      sats: Math.round(btc * SATS_PER_BITCOIN),
      [key]: anchoredValue
    }
    currencyValuesRef.current = nextValues
    setCurrencyValues(nextValues)
  }

  function handleValueChange(key: CurrencyKey, value: number) {
    lastChangeKeyRef.current = key
    setLastChangedKey(key)
    applyAnchoredValues(key, value)
  }

  function applyDatePrices(datePrices: PricesMap | null) {
    datePricesRef.current = datePrices
    const key = getAnchorKey(lastChangeKeyRef.current, getActivePrices())
    lastChangeKeyRef.current = key
    setLastChangedKey(key)
    const anchoredValue = currencyValuesRef.current[key]
    applyAnchoredValues(key, hasInitializedRef.current ? anchoredValue : 1)
    hasInitializedRef.current = true
  }

  function stopLoadingIfLatestRequest(requestId: number) {
    if (requestId === priceRequestIdRef.current) {
      animateLoading(false)
    }
  }

  async function refreshPricesForDate(value: Date, allowNetwork = true) {
    const requestId = priceRequestIdRef.current + 1
    priceRequestIdRef.current = requestId
    const timestamp = Math.floor(
      new Date(value).setHours(0, 0, 0, 0) / MS_PER_SECOND
    )
    animateLoading(true)
    try {
      const datePrices = await resolvePricesAt(timestamp, allowNetwork)
      if (requestId === priceRequestIdRef.current) {
        applyDatePrices(datePrices)
      }
    } catch (error) {
      stopLoadingIfLatestRequest(requestId)
      throw error
    }
    stopLoadingIfLatestRequest(requestId)
  }

  function handleDragStart() {
    animateLoading(true)
  }

  function handleToggleWrittenNumbers() {
    const next = !showWrittenNumbers
    writtenNumberH.set(
      withTiming(next ? WRITTEN_NUMBER_HEIGHT : 0, {
        duration: WRITTEN_NUMBER_DURATION
      })
    )
    setShowWrittenNumbers(next)
  }

  function handleToggleEuropeanScale() {
    setUseEuropeanScale((prev) => !prev)
  }

  function handleDateChange(value: Date) {
    dateRef.current = value
    setDate(value)
    void refreshPricesForDate(value)
  }

  function handleTodayPress() {
    handleDateChange(new Date())
    setPickerKey((prev) => prev + 1)
  }

  // refreshPricesForDate only closes over refs, state setters and shared
  // values, so the first render's instance stays valid for the screen's life.
  const refreshPricesForDateRef = useRef(refreshPricesForDate)

  // useCallback required: useFocusEffect re-runs whenever the callback identity
  // changes, which would refetch on every keystroke and overwrite input state.
  useFocusEffect(
    useCallback(() => {
      void refreshPricesForDateRef.current(dateRef.current, isAutoConnection())
    }, [])
  )

  return (
    <>
      <Stack.Screen options={{ headerTitle: ConverterHeader }} />
      <SSMainLayout style={styles.mainLayout}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <SSVStack gap="none" justifyBetween>
            <SSVStack gap="none">
              <Animated.View style={animStyle0}>
                <SSVStack
                  itemsCenter
                  widthFull
                  gap="none"
                  style={styles.inputContainer}
                >
                  <SSCurrencyInput
                    value={currencyValues.sats.toString()}
                    size="large"
                    onChangeValue={(value) => handleValueChange('sats', value)}
                    align="center"
                    style={styles.currencyInputLarge}
                  />
                  <Animated.View style={writtenNumberAnimStyle}>
                    <SSText
                      size="xs"
                      color="muted"
                      style={styles.writtenNumber}
                    >
                      {formatLargeNumber(currencyValues.sats, useEuropeanScale)}
                    </SSText>
                  </Animated.View>
                  <SSText
                    size="xs"
                    color="muted"
                    uppercase
                    style={styles.currencyLabelLarge}
                  >
                    ⚪️ {t('converter.currency.sats')}
                  </SSText>
                </SSVStack>
              </Animated.View>
              <Animated.View style={animStyle1}>
                <SSVStack
                  itemsCenter
                  widthFull
                  gap="none"
                  style={styles.inputContainer}
                >
                  <SSCurrencyInput
                    value={formatBtc(currencyValues.bitcoin)}
                    size="large"
                    onChangeValue={(value) =>
                      handleValueChange('bitcoin', value)
                    }
                    align="center"
                    style={styles.currencyInputLarge}
                  />
                  <Animated.View style={writtenNumberAnimStyle}>
                    <SSText
                      size="xs"
                      color="muted"
                      style={styles.writtenNumber}
                    >
                      {formatLargeNumber(
                        currencyValues.bitcoin,
                        useEuropeanScale
                      )}
                    </SSText>
                  </Animated.View>
                  <SSText
                    size="xs"
                    color="muted"
                    uppercase
                    style={styles.currencyLabelLarge}
                  >
                    🌍 {t('converter.currency.bitcoin')}
                  </SSText>
                </SSVStack>
              </Animated.View>
              <SSVStack gap="none" style={styles.currencySection}>
                <Animated.View style={animStyle2}>
                  <SSHStack gap="none" style={styles.rowSeparator}>
                    <SSVStack
                      itemsCenter
                      gap="none"
                      style={styles.currencyBlock}
                    >
                      <SSCurrencyInput
                        decimal={2}
                        value={currencyValues.USD.toString()}
                        size="small"
                        onChangeValue={(value) =>
                          handleValueChange('USD', value)
                        }
                        align="center"
                        style={styles.currencyInput}
                      />
                      <Animated.View style={writtenNumberAnimStyle}>
                        <SSText
                          size="xs"
                          color="muted"
                          style={styles.writtenNumber}
                        >
                          {formatLargeNumber(
                            currencyValues.USD,
                            useEuropeanScale
                          )}
                        </SSText>
                      </Animated.View>
                      <SSText
                        size="xs"
                        color="muted"
                        style={styles.currencyLabel}
                      >
                        🇺🇸 {t('converter.currency.usd')}
                      </SSText>
                    </SSVStack>
                    <SSVStack
                      itemsCenter
                      gap="none"
                      style={styles.currencyBlockNoBorder}
                    >
                      <SSCurrencyInput
                        decimal={2}
                        value={currencyValues.EUR.toString()}
                        size="small"
                        onChangeValue={(value) =>
                          handleValueChange('EUR', value)
                        }
                        align="center"
                        style={styles.currencyInput}
                      />
                      <Animated.View style={writtenNumberAnimStyle}>
                        <SSText
                          size="xs"
                          color="muted"
                          style={styles.writtenNumber}
                        >
                          {formatLargeNumber(
                            currencyValues.EUR,
                            useEuropeanScale
                          )}
                        </SSText>
                      </Animated.View>
                      <SSText
                        size="xs"
                        color="muted"
                        style={styles.currencyLabel}
                      >
                        🇪🇺 {t('converter.currency.eur')}
                      </SSText>
                    </SSVStack>
                  </SSHStack>
                </Animated.View>
                <Animated.View style={animStyle3}>
                  <SSHStack gap="none" style={styles.rowSeparator}>
                    <SSVStack
                      itemsCenter
                      gap="none"
                      style={styles.currencyBlock}
                    >
                      <SSCurrencyInput
                        decimal={2}
                        value={currencyValues.GBP.toString()}
                        size="small"
                        onChangeValue={(value) =>
                          handleValueChange('GBP', value)
                        }
                        align="center"
                        style={styles.currencyInput}
                      />
                      <Animated.View style={writtenNumberAnimStyle}>
                        <SSText
                          size="xs"
                          color="muted"
                          style={styles.writtenNumber}
                        >
                          {formatLargeNumber(
                            currencyValues.GBP,
                            useEuropeanScale
                          )}
                        </SSText>
                      </Animated.View>
                      <SSText
                        size="xs"
                        color="muted"
                        style={styles.currencyLabel}
                      >
                        🇬🇧 {t('converter.currency.gbp')}
                      </SSText>
                    </SSVStack>
                    <SSVStack
                      itemsCenter
                      gap="none"
                      style={styles.currencyBlockNoBorder}
                    >
                      <SSCurrencyInput
                        decimal={2}
                        value={currencyValues.CAD.toString()}
                        size="small"
                        onChangeValue={(value) =>
                          handleValueChange('CAD', value)
                        }
                        align="center"
                        style={styles.currencyInput}
                      />
                      <Animated.View style={writtenNumberAnimStyle}>
                        <SSText
                          size="xs"
                          color="muted"
                          style={styles.writtenNumber}
                        >
                          {formatLargeNumber(
                            currencyValues.CAD,
                            useEuropeanScale
                          )}
                        </SSText>
                      </Animated.View>
                      <SSText
                        size="xs"
                        color="muted"
                        style={styles.currencyLabel}
                      >
                        🇨🇦 {t('converter.currency.cad')}
                      </SSText>
                    </SSVStack>
                  </SSHStack>
                </Animated.View>
                <Animated.View style={animStyle4}>
                  <SSHStack gap="none" style={styles.rowSeparator}>
                    <SSVStack
                      itemsCenter
                      gap="none"
                      style={styles.currencyBlock}
                    >
                      <SSCurrencyInput
                        decimal={2}
                        value={currencyValues.CHF.toString()}
                        size="small"
                        onChangeValue={(value) =>
                          handleValueChange('CHF', value)
                        }
                        align="center"
                        style={styles.currencyInput}
                      />
                      <Animated.View style={writtenNumberAnimStyle}>
                        <SSText
                          size="xs"
                          color="muted"
                          style={styles.writtenNumber}
                        >
                          {formatLargeNumber(
                            currencyValues.CHF,
                            useEuropeanScale
                          )}
                        </SSText>
                      </Animated.View>
                      <SSText
                        size="xs"
                        color="muted"
                        style={styles.currencyLabel}
                      >
                        🇨🇭 {t('converter.currency.chf')}
                      </SSText>
                    </SSVStack>
                    <SSVStack
                      itemsCenter
                      gap="none"
                      style={styles.currencyBlockNoBorder}
                    >
                      <SSCurrencyInput
                        decimal={2}
                        value={currencyValues.JPY.toString()}
                        size="small"
                        onChangeValue={(value) =>
                          handleValueChange('JPY', value)
                        }
                        align="center"
                        style={styles.currencyInput}
                      />
                      <Animated.View style={writtenNumberAnimStyle}>
                        <SSText
                          size="xs"
                          color="muted"
                          style={styles.writtenNumber}
                        >
                          {formatLargeNumber(
                            currencyValues.JPY,
                            useEuropeanScale
                          )}
                        </SSText>
                      </Animated.View>
                      <SSText
                        size="xs"
                        color="muted"
                        style={styles.currencyLabel}
                      >
                        🇯🇵 {t('converter.currency.jpy')}
                      </SSText>
                    </SSVStack>
                  </SSHStack>
                </Animated.View>
              </SSVStack>
            </SSVStack>
            <SSVStack style={styles.dateContainer} gap="sm">
              <SSDatePicker
                key={pickerKey}
                value={date}
                onChange={handleDateChange}
                onDragStart={handleDragStart}
                width="80%"
                height={DATE_PICKER_HEIGHT}
                fontSize={Sizes.text.fontSize['2xl']}
                textColor={Colors.white}
                fadeColor={Colors.gray[950]}
                markColor={Colors.gray[950]}
                markHeight={DATE_PICKER_MARK_HEIGHT}
                startYear={DATE_PICKER_START_YEAR}
              />
              <SSVStack gap="sm" style={styles.toggleRow}>
                <SSButton
                  key="today"
                  label={t('date.today')}
                  variant="outline"
                  onPress={handleTodayPress}
                  disabled={isToday(date, nowMs)}
                />
                <SSHStack gap="sm">
                  <SSButton
                    label={t('converter.writtenNumbers')}
                    variant="outline"
                    onPress={handleToggleWrittenNumbers}
                    style={
                      showWrittenNumbers
                        ? [styles.toggleButton, styles.toggleButtonActive]
                        : styles.toggleButton
                    }
                  />
                  <SSButton
                    label={t('converter.europeanScale')}
                    variant="outline"
                    onPress={handleToggleEuropeanScale}
                    disabled={!showWrittenNumbers}
                    style={
                      useEuropeanScale
                        ? [styles.toggleButton, styles.toggleButtonActive]
                        : styles.toggleButton
                    }
                  />
                </SSHStack>
              </SSVStack>
            </SSVStack>
          </SSVStack>
        </ScrollView>
      </SSMainLayout>
    </>
  )
}

const styles = StyleSheet.create({
  currencyBlock: {
    borderColor: Colors.gray[875],
    borderRightWidth: 1,
    flex: 1,
    paddingHorizontal: 4,
    paddingVertical: 2
  },
  currencyBlockNoBorder: {
    flex: 1,
    paddingHorizontal: 4,
    paddingVertical: 2
  },
  currencyInput: {
    backgroundColor: transparent,
    height: 32,
    letterSpacing: 0.5,
    paddingBottom: 0,
    paddingTop: 8
  },
  currencyInputLarge: {
    backgroundColor: transparent,
    height: 44,
    letterSpacing: 1,
    paddingBottom: 0,
    paddingTop: 10
  },
  currencyLabel: {
    paddingBottom: 6,
    textAlign: 'center',
    width: '100%'
  },
  currencyLabelLarge: {
    paddingBottom: 14,
    paddingTop: 2,
    textAlign: 'center',
    width: '100%'
  },
  currencySection: {
    borderColor: Colors.gray[875],
    borderTopWidth: 1
  },
  dateContainer: {
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    paddingBottom: Layout.mainContainer.paddingBottom
  },
  headerTitle: {
    letterSpacing: 1
  },
  inputContainer: {
    borderColor: Colors.gray[875],
    borderTopWidth: 1,
    paddingBottom: 4,
    paddingTop: 8
  },
  mainLayout: {
    paddingHorizontal: 0,
    paddingTop: 0
  },
  rowSeparator: {
    borderBottomWidth: 1,
    borderColor: Colors.gray[875]
  },
  scrollContent: {
    flexGrow: 1
  },
  toggleButton: {
    flex: 1
  },
  toggleButtonActive: {
    backgroundColor: Colors.gray[700]
  },
  toggleRow: {
    width: '100%'
  },
  writtenNumber: {
    paddingBottom: 2,
    textAlign: 'center',
    width: '100%'
  }
})
