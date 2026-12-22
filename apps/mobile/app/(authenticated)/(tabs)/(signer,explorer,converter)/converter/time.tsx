import { Stack } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import SSButton from '@/components/SSButton'
import SSCurrencyInput from '@/components/SSCurrencyInput'
import SSDatePicker from '@/components/SSDatePicker'
import SSManualFetchButton from '@/components/SSManualFetchButton'
import SSText from '@/components/SSText'
import SSTimeZoneMap from '@/components/SSTimeZoneMap'
import SSWorldClock from '@/components/SSWorldClock'
import SSWorldClockSearch from '@/components/SSWorldClockSearch'
import { MS_PER_SECOND } from '@/constants/time'
import { useChainTip } from '@/hooks/useChainTip'
import { useWorldClock } from '@/hooks/useWorldClock'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useSettingsStore } from '@/store/settings'
import { Colors, Layout, Sizes } from '@/styles'
import { transparent } from '@/styles/colors'
import { buildTimeConversion, estimateHeightForDate } from '@/utils/bitcoinTime'
import type {
  ChainTip,
  TimeAnchor,
  TimeDirection,
  TimeField,
  TimeUnit
} from '@/utils/bitcoinTime'
import { formatSatsCompact } from '@/utils/dashboardData'
import { formatDateShort } from '@/utils/date'

const DATE_PICKER_START_YEAR = 2009
const DATE_PICKER_YEARS_AHEAD = 50
const DATE_PICKER_HEIGHT = 160
const DATE_PICKER_MARK_HEIGHT = 46
const UNIT_DECIMALS = 2

const UNIT_ROWS: [TimeUnit, TimeUnit][] = [
  ['minutes', 'hours'],
  ['days', 'weeks'],
  ['months', 'years']
]

const UNIT_LABELS: Record<TimeUnit, string> = {
  days: t('converter.time.unit.days'),
  hours: t('converter.time.unit.hours'),
  minutes: t('converter.time.unit.minutes'),
  months: t('converter.time.unit.months'),
  weeks: t('converter.time.unit.weeks'),
  years: t('converter.time.unit.years')
}

function TimeHeader() {
  return (
    <SSText uppercase style={styles.headerTitle}>
      {t('navigation.item.time')}
    </SSText>
  )
}

function dayKey(date: Date) {
  return date.toDateString()
}

// The picker only resolves whole days, so keep the tip's time of day rather
// than snapping the estimate to midnight.
function withTipTimeOfDay(date: Date, tip: ChainTip) {
  const tipDate = new Date(tip.timestampSec * MS_PER_SECOND)
  const next = new Date(date)
  next.setHours(tipDate.getHours(), tipDate.getMinutes(), 0, 0)
  return next
}

function getDateLabel(isTip: boolean, direction: TimeDirection) {
  if (isTip) {
    return t('converter.time.tipNow')
  }
  return direction === 'past'
    ? t('converter.time.minedAround')
    : t('converter.time.expectedAround')
}

type InfoRowProps = {
  label: string
  value: string
}

function InfoRow({ label, value }: InfoRowProps) {
  return (
    <SSHStack justifyBetween style={styles.infoRow}>
      <SSText size="xs" color="muted" uppercase style={styles.infoLabel}>
        {label}
      </SSText>
      <SSText size="sm">{value}</SSText>
    </SSHStack>
  )
}

type TimeConverterProps = {
  tip: ChainTip
  isFallback: boolean
}

function TimeConverter({ tip, isFallback }: TimeConverterProps) {
  const [currencyUnit, useZeroPadding] = useSettingsStore(
    useShallow((state) => [state.currencyUnit, state.useZeroPadding])
  )
  const [anchor, setAnchor] = useState<TimeAnchor | null>(null)
  const [direction, setDirection] = useState<TimeDirection>('future')
  const [pickerKey, setPickerKey] = useState(() =>
    dayKey(new Date(tip.timestampSec * MS_PER_SECOND))
  )

  const view = buildTimeConversion(anchor, direction, tip)
  const worldClock = useWorldClock(view.estimatedDate)

  function syncPicker(
    nextAnchor: TimeAnchor | null,
    nextDirection = direction
  ) {
    const next = buildTimeConversion(nextAnchor, nextDirection, tip)
    setPickerKey(dayKey(next.estimatedDate))
  }

  // A height, date or hour anchor derives its own side of the tip, so a
  // distance typed next must stay on the side the screen shows.
  function handleFieldChange(field: TimeField, value: number) {
    const nextAnchor = { field, value }
    setAnchor(nextAnchor)
    setDirection(view.direction)
    syncPicker(nextAnchor, view.direction)
  }

  function handleDirectionChange(nextDirection: TimeDirection) {
    // A typed height already fixes the side of the tip, so flip it as a
    // distance instead.
    const nextAnchor: TimeAnchor | null =
      anchor?.field === 'height'
        ? { field: 'blocks', value: view.distance }
        : anchor
    setAnchor(nextAnchor)
    setDirection(nextDirection)
    syncPicker(nextAnchor, nextDirection)
  }

  function handleDateChange(date: Date) {
    const height = estimateHeightForDate(withTipTimeOfDay(date, tip), tip)
    setAnchor({ field: 'height', value: height })
  }

  // Keeps the minutes past the hour, so tapping an hour moves by whole hours.
  function handleSelectColumn(column: number) {
    const targetColumnStart = worldClock.columns[worldClock.targetColumn]
    const columnStart = worldClock.columns[column]
    if (!targetColumnStart || !columnStart) {
      return
    }
    const minutesIntoHour =
      view.estimatedDate.getTime() - targetColumnStart.getTime()
    const height = estimateHeightForDate(
      new Date(columnStart.getTime() + minutesIntoHour),
      tip
    )
    const nextAnchor: TimeAnchor = { field: 'height', value: height }
    setAnchor(nextAnchor)
    syncPicker(nextAnchor)
  }

  function handleNowPress() {
    setAnchor(null)
    syncPicker(null)
  }

  const dateLabel = getDateLabel(view.isTip, view.direction)

  return (
    <SSVStack gap="none" justifyBetween>
      <SSVStack gap="none">
        <SSVStack
          itemsCenter
          widthFull
          gap="none"
          style={styles.inputContainer}
        >
          <SSCurrencyInput
            decimal={0}
            value={view.values.height.toString()}
            size="large"
            onChangeValue={(value) => handleFieldChange('height', value)}
            align="center"
            style={styles.inputLarge}
          />
          <SSText size="xs" color="muted" uppercase style={styles.labelLarge}>
            {t('converter.time.blockHeight')}
          </SSText>
        </SSVStack>

        <SSVStack
          itemsCenter
          widthFull
          gap="none"
          style={styles.inputContainer}
        >
          <SSCurrencyInput
            decimal={0}
            value={view.values.blocks.toString()}
            size="large"
            onChangeValue={(value) => handleFieldChange('blocks', value)}
            align="center"
            style={styles.inputLarge}
          />
          <SSText size="xs" color="muted" uppercase style={styles.labelLarge}>
            {t('converter.time.blocksAway')}
          </SSText>
          <SSHStack gap="sm" style={styles.directionRow}>
            <SSButton
              label={t('converter.time.past')}
              variant="outline"
              onPress={() => handleDirectionChange('past')}
              style={
                view.direction === 'past' && !view.isTip
                  ? [styles.directionButton, styles.directionButtonActive]
                  : styles.directionButton
              }
            />
            <SSButton
              label={t('converter.time.future')}
              variant="outline"
              onPress={() => handleDirectionChange('future')}
              style={
                view.direction === 'future' && !view.isTip
                  ? [styles.directionButton, styles.directionButtonActive]
                  : styles.directionButton
              }
            />
          </SSHStack>
        </SSVStack>

        <SSVStack gap="none" style={styles.unitSection}>
          {UNIT_ROWS.map(([left, right]) => (
            <SSHStack key={left} gap="none" style={styles.rowSeparator}>
              {[left, right].map((unit, index) => (
                <SSVStack
                  key={unit}
                  itemsCenter
                  gap="none"
                  style={index === 0 ? styles.unitBlock : styles.unitBlockLast}
                >
                  <SSCurrencyInput
                    decimal={UNIT_DECIMALS}
                    value={view.values[unit].toString()}
                    size="small"
                    onChangeValue={(value) => handleFieldChange(unit, value)}
                    align="center"
                    style={styles.input}
                  />
                  <SSText size="xs" color="muted" style={styles.label}>
                    {UNIT_LABELS[unit]}
                  </SSText>
                </SSVStack>
              ))}
            </SSHStack>
          ))}
        </SSVStack>

        <SSVStack gap="none" style={styles.infoSection}>
          <InfoRow
            label={dateLabel}
            value={formatDateShort(
              view.estimatedDate.getTime() / MS_PER_SECOND
            )}
          />
          <InfoRow
            label={t('converter.time.halvingEpoch')}
            value={`#${view.halvingEpoch}`}
          />
          <InfoRow
            label={t('converter.time.subsidy')}
            value={formatSatsCompact(
              view.subsidySats,
              false,
              currencyUnit,
              useZeroPadding
            )}
          />
          <InfoRow
            label={t('converter.time.toHalving')}
            value={t('converter.time.blocksCount', {
              blocks: view.blocksToHalving.toLocaleString('en-US')
            })}
          />
          <InfoRow
            label={t('converter.time.difficultyEpoch')}
            value={`#${view.difficultyEpoch}`}
          />
          <InfoRow
            label={t('converter.time.toRetarget')}
            value={t('converter.time.blocksCount', {
              blocks: view.blocksToRetarget.toLocaleString('en-US')
            })}
          />
        </SSVStack>

        <SSVStack gap="none" style={styles.worldSection}>
          <SSText size="xs" color="muted" uppercase style={styles.sectionTitle}>
            {t('converter.time.world.title')}
          </SSText>
          <SSTimeZoneMap
            highlightedOffsetsMinutes={worldClock.map.highlightedOffsetsMinutes}
            homeOffsetMinutes={worldClock.map.homeOffsetMinutes}
            markers={worldClock.map.markers}
            target={view.estimatedDate}
          />
          <SSText size="2xxs" style={styles.attribution}>
            {t('converter.time.world.mapAttribution')}
          </SSText>
          <SSWorldClockSearch
            query={worldClock.query}
            results={worldClock.results}
            onChangeQuery={worldClock.setQuery}
            onSelect={worldClock.selectResult}
          />
          <SSWorldClock
            canRemove={worldClock.canRemove}
            rows={worldClock.rows}
            targetColumn={worldClock.targetColumn}
            onRemove={worldClock.remove}
            onSelectColumn={handleSelectColumn}
            onSetHome={worldClock.setHome}
          />
          <SSText size="xxs" color="muted" style={styles.worldHint}>
            {t('converter.time.world.hint')}
          </SSText>
        </SSVStack>
      </SSVStack>

      <SSVStack style={styles.dateContainer} gap="sm">
        <SSDatePicker
          allowFuture
          key={pickerKey}
          value={view.estimatedDate}
          onChange={handleDateChange}
          width="80%"
          height={DATE_PICKER_HEIGHT}
          fontSize={Sizes.text.fontSize['2xl']}
          textColor={Colors.white}
          fadeColor={Colors.gray[950]}
          markColor={Colors.gray[950]}
          markHeight={DATE_PICKER_MARK_HEIGHT}
          startYear={DATE_PICKER_START_YEAR}
          endYear={new Date().getFullYear() + DATE_PICKER_YEARS_AHEAD}
        />
        <View style={styles.fullWidth}>
          <SSButton
            label={t('converter.time.now')}
            variant="outline"
            onPress={handleNowPress}
            disabled={view.isTip}
          />
        </View>
        <SSText size="xs" color="muted" center style={styles.note}>
          {isFallback ? `${t('converter.time.fallbackNote')} ` : ''}
          {t('converter.time.estimateNote', {
            height: tip.height.toLocaleString('en-US')
          })}
        </SSText>
      </SSVStack>
    </SSVStack>
  )
}

export default function TimeConverterScreen() {
  const { chainQuery, height, isFallback, network, refetchTip, timestampSec } =
    useChainTip()

  return (
    <>
      <Stack.Screen options={{ headerTitle: TimeHeader }} />
      <SSMainLayout style={styles.mainLayout}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {height !== null && timestampSec !== null ? (
            // Heights only mean a date on their own chain, so a network
            // switch starts the converter over from the new tip.
            <TimeConverter
              key={network}
              isFallback={isFallback}
              tip={{ height, timestampSec }}
            />
          ) : (
            <SSVStack itemsCenter style={styles.waiting}>
              <SSText color="muted">{t('converter.time.waitingForTip')}</SSText>
              <SSManualFetchButton
                loading={chainQuery.isFetching}
                network={network}
                onPress={refetchTip}
              />
            </SSVStack>
          )}
        </ScrollView>
      </SSMainLayout>
    </>
  )
}

const styles = StyleSheet.create({
  attribution: {
    color: Colors.gray[500],
    paddingHorizontal: 20,
    paddingVertical: 8
  },
  dateContainer: {
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    paddingBottom: Layout.mainContainer.paddingBottom
  },
  directionButton: {
    flex: 1
  },
  directionButtonActive: {
    backgroundColor: Colors.gray[700]
  },
  directionRow: {
    paddingBottom: 14,
    paddingHorizontal: 20,
    width: '100%'
  },
  fullWidth: {
    width: '100%'
  },
  headerTitle: {
    letterSpacing: 1
  },
  infoLabel: {
    letterSpacing: 1
  },
  infoRow: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderColor: Colors.gray[875],
    paddingHorizontal: 20,
    paddingVertical: 12
  },
  infoSection: {
    borderColor: Colors.gray[875],
    borderTopWidth: 1,
    marginTop: 24
  },
  input: {
    backgroundColor: transparent,
    height: 32,
    letterSpacing: 0.5,
    paddingBottom: 0,
    paddingTop: 8
  },
  inputContainer: {
    borderColor: Colors.gray[875],
    borderTopWidth: 1,
    paddingBottom: 4,
    paddingTop: 8
  },
  inputLarge: {
    backgroundColor: transparent,
    height: 44,
    letterSpacing: 1,
    paddingBottom: 0,
    paddingTop: 10
  },
  label: {
    paddingBottom: 6,
    textAlign: 'center',
    width: '100%'
  },
  labelLarge: {
    paddingBottom: 14,
    paddingTop: 2,
    textAlign: 'center',
    width: '100%'
  },
  mainLayout: {
    paddingHorizontal: 0,
    paddingTop: 0
  },
  note: {
    paddingHorizontal: 12
  },
  rowSeparator: {
    borderBottomWidth: 1,
    borderColor: Colors.gray[875]
  },
  scrollContent: {
    flexGrow: 1
  },
  sectionTitle: {
    letterSpacing: 1,
    paddingBottom: 12,
    paddingHorizontal: 20
  },
  unitBlock: {
    borderColor: Colors.gray[875],
    borderRightWidth: 1,
    flex: 1,
    paddingHorizontal: 4,
    paddingVertical: 2
  },
  unitBlockLast: {
    flex: 1,
    paddingHorizontal: 4,
    paddingVertical: 2
  },
  unitSection: {
    borderColor: Colors.gray[875],
    borderTopWidth: 1
  },
  waiting: {
    flex: 1,
    justifyContent: 'center',
    padding: 40
  },
  worldHint: {
    paddingHorizontal: 20,
    paddingTop: 10
  },
  worldSection: {
    marginTop: 32
  }
})
