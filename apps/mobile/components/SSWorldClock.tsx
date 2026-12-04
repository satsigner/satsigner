import { Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { SSIconCloseThin, SSIconHome } from '@/components/icons'
import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { HourCell, HourPeriod } from '@/utils/timeZones'
import type { WorldClockRow } from '@/utils/worldClock'

type SSWorldClockProps = {
  rows: WorldClockRow[]
  targetColumn: number
  canRemove: boolean
  onSelectColumn: (column: number) => void
  onRemove: (id: string) => void
  onSetHome: (id: string) => void
}

const ROW_HEIGHT = 58
const CELL_WIDTH = 34
const CELL_GAP = 2
const CELL_VERTICAL_INSET = 9
const ACTION_ICON_SIZE = 13
const HIT_SLOP = 8
const STRIP_LEAD_COLUMNS = 2
const HALF_HOUR_DIGITS = 2
const NOON = 12

const PERIOD_FILL: Record<HourPeriod, string> = {
  day: Colors.gray[700],
  night: Colors.gray[880],
  twilight: Colors.gray[820]
}
const PERIOD_TEXT: Record<HourPeriod, string> = {
  day: Colors.white,
  night: Colors.gray[300],
  twilight: Colors.gray[75]
}

function hourLabel(cell: HourCell) {
  return String(cell.hour % NOON || NOON)
}

function HourCellView({ cell }: { cell: HourCell }) {
  if (cell.dayStart) {
    return (
      <View style={[styles.cell, styles.dayStartCell]}>
        <SSText size="2xxs" style={styles.dayStartMonth}>
          {cell.dayStart.month}
        </SSText>
        <SSText size="sm" weight="medium" style={styles.dayStartDay}>
          {cell.dayStart.day}
        </SSText>
      </View>
    )
  }

  return (
    <View style={[styles.cell, { backgroundColor: PERIOD_FILL[cell.period] }]}>
      <SSText size="sm" style={{ color: PERIOD_TEXT[cell.period] }}>
        {hourLabel(cell)}
        {cell.minute !== 0 && (
          <SSText size="2xxs" style={{ color: PERIOD_TEXT[cell.period] }}>
            {String(cell.minute).padStart(HALF_HOUR_DIGITS, '0')}
          </SSText>
        )}
      </SSText>
      <SSText size="2xxs" style={styles.meridiem}>
        {cell.hour < NOON ? 'am' : 'pm'}
      </SSText>
    </View>
  )
}

type LocationCellProps = {
  row: WorldClockRow
  canRemove: boolean
  onRemove: (id: string) => void
  onSetHome: (id: string) => void
}

function LocationCell({
  row,
  canRemove,
  onRemove,
  onSetHome
}: LocationCellProps) {
  const { location } = row
  return (
    <View style={styles.locationRow}>
      <View style={styles.actions}>
        <Pressable
          accessibilityLabel={t('converter.time.world.setHome', {
            name: location.name
          })}
          accessibilityRole="button"
          accessibilityState={{ selected: row.isHome }}
          hitSlop={HIT_SLOP}
          onPress={() => onSetHome(location.id)}
        >
          <SSIconHome
            color={row.isHome ? Colors.white : Colors.gray[500]}
            filled={row.isHome}
            height={ACTION_ICON_SIZE}
            width={ACTION_ICON_SIZE}
          />
        </Pressable>
        {canRemove && (
          <Pressable
            accessibilityLabel={t('converter.time.world.remove', {
              name: location.name
            })}
            accessibilityRole="button"
            hitSlop={HIT_SLOP}
            onPress={() => onRemove(location.id)}
          >
            <SSIconCloseThin
              color={Colors.gray[500]}
              height={ACTION_ICON_SIZE}
              width={ACTION_ICON_SIZE}
            />
          </Pressable>
        )}
      </View>
      <View style={styles.place}>
        <View style={styles.placeTitle}>
          <SSText size="sm" numberOfLines={1} style={styles.placeName}>
            {location.name}
          </SSText>
          {row.offsetLabel !== '' && (
            <SSText size="xxs" style={styles.offset}>
              {row.offsetLabel}
            </SSText>
          )}
        </View>
        <SSText size="xxs" numberOfLines={1} style={styles.faint}>
          {row.abbreviation}
          {location.country ? ` · ${location.country}` : ''}
        </SSText>
      </View>
      <View style={styles.clock}>
        <SSText size="md" weight="light">
          {row.time}
          <SSText size="xxs" style={styles.faint}>
            {` ${row.meridiem}`}
          </SSText>
        </SSText>
        <SSText
          size="xxs"
          style={row.isOtherDay ? styles.otherDay : styles.faint}
        >
          {row.date}
        </SSText>
      </View>
    </View>
  )
}

function SSWorldClock({
  rows,
  targetColumn,
  canRemove,
  onSelectColumn,
  onRemove,
  onSetHome
}: SSWorldClockProps) {
  const leadOffset = Math.max(0, targetColumn - STRIP_LEAD_COLUMNS) * CELL_WIDTH

  return (
    <View style={styles.table}>
      <View style={styles.locations}>
        {rows.map((row) => (
          <LocationCell
            key={row.location.id}
            row={row}
            canRemove={canRemove}
            onRemove={onRemove}
            onSetHome={onSetHome}
          />
        ))}
      </View>
      <ScrollView
        horizontal
        contentOffset={{ x: leadOffset, y: 0 }}
        showsHorizontalScrollIndicator={false}
        style={styles.stripScroll}
      >
        <View>
          {rows.map((row) => (
            <View key={row.location.id} style={styles.strip}>
              {row.cells.map((cell, column) => (
                <Pressable
                  key={cell.key}
                  accessibilityLabel={`${row.location.name} ${hourLabel(cell)}`}
                  onPress={() => onSelectColumn(column)}
                  style={styles.cellSlot}
                >
                  <HourCellView cell={cell} />
                </Pressable>
              ))}
            </View>
          ))}
          <View
            pointerEvents="none"
            style={[
              styles.targetColumn,
              {
                height: rows.length * ROW_HEIGHT,
                left: targetColumn * CELL_WIDTH
              }
            ]}
          />
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  actions: {
    alignItems: 'center',
    gap: 10,
    justifyContent: 'center',
    width: 18
  },
  cell: {
    alignItems: 'center',
    borderRadius: 2,
    flex: 1,
    justifyContent: 'center'
  },
  cellSlot: {
    paddingHorizontal: CELL_GAP / 2,
    paddingVertical: CELL_VERTICAL_INSET,
    width: CELL_WIDTH
  },
  clock: {
    alignItems: 'flex-end',
    width: 66
  },
  dayStartCell: {
    backgroundColor: Colors.gray[100]
  },
  dayStartDay: {
    color: Colors.black,
    lineHeight: 14
  },
  dayStartMonth: {
    color: Colors.gray[800],
    letterSpacing: 0.5
  },
  faint: {
    color: Colors.gray[450]
  },
  locationRow: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderColor: Colors.gray[875],
    flexDirection: 'row',
    gap: 8,
    height: ROW_HEIGHT,
    paddingRight: 8
  },
  locations: {
    flex: 1
  },
  meridiem: {
    color: Colors.gray[450]
  },
  offset: {
    color: Colors.gray[450]
  },
  otherDay: {
    color: Colors.white
  },
  place: {
    flex: 1,
    gap: 2
  },
  placeName: {
    color: Colors.white,
    flexShrink: 1
  },
  placeTitle: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: 5
  },
  strip: {
    borderBottomWidth: 1,
    borderColor: Colors.gray[875],
    flexDirection: 'row',
    height: ROW_HEIGHT
  },
  stripScroll: {
    flexGrow: 0,
    width: CELL_WIDTH * 4.5
  },
  table: {
    borderColor: Colors.gray[875],
    borderTopWidth: 1,
    flexDirection: 'row'
  },
  targetColumn: {
    borderColor: Colors.white,
    borderRadius: 3,
    borderWidth: 1,
    position: 'absolute',
    top: 0,
    width: CELL_WIDTH
  }
})

export default SSWorldClock
