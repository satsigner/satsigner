import { StyleSheet, View } from 'react-native'

import { SSIconCloseThin, SSIconHome } from '@/components/icons'
import SSIconButton from '@/components/SSIconButton'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import { formatHourCell, formatHourCellLabel } from '@/utils/timeZones'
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

const CELL_HEIGHT = 44
const ACTION_ICON_SIZE = 14
const HIT_SLOP = 10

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

  const { hour, meridiem, minutes } = formatHourCell(cell)
  return (
    <View style={[styles.cell, { backgroundColor: PERIOD_FILL[cell.period] }]}>
      <SSText size="sm" style={{ color: PERIOD_TEXT[cell.period] }}>
        {hour}
        {minutes && (
          <SSText size="2xxs" style={{ color: PERIOD_TEXT[cell.period] }}>
            {minutes}
          </SSText>
        )}
      </SSText>
      <SSText size="2xxs" style={styles.meridiem}>
        {meridiem}
      </SSText>
    </View>
  )
}

type WorldClockLocationRowProps = {
  row: WorldClockRow
  targetColumn: number
  canRemove: boolean
  onSelectColumn: (column: number) => void
  onRemove: (id: string) => void
  onSetHome: (id: string) => void
}

function WorldClockLocationRow({
  row,
  targetColumn,
  canRemove,
  onSelectColumn,
  onRemove,
  onSetHome
}: WorldClockLocationRowProps) {
  const { location } = row

  return (
    <SSVStack gap="sm" style={styles.row}>
      <SSHStack gap="sm" style={styles.header}>
        <SSIconButton
          accessibilityLabel={t('converter.time.world.setHome', {
            name: location.name
          })}
          accessibilityRole="button"
          accessibilityState={{ selected: row.isHome }}
          hitSlop={HIT_SLOP}
          onPress={() => onSetHome(location.id)}
          style={styles.homeButton}
        >
          <SSIconHome
            color={row.isHome ? Colors.white : Colors.gray[500]}
            filled={row.isHome}
            height={ACTION_ICON_SIZE}
            width={ACTION_ICON_SIZE}
          />
        </SSIconButton>

        <SSVStack gap="xxs" style={styles.place}>
          <SSHStack gap="xs" style={styles.placeTitle}>
            <SSText size="md" numberOfLines={1} style={styles.placeName}>
              {location.name}
            </SSText>
            {row.offsetLabel !== '' && (
              <SSText size="xs" style={styles.faint}>
                {row.offsetLabel}
              </SSText>
            )}
          </SSHStack>
          <SSText size="xxs" numberOfLines={1} style={styles.faint}>
            {row.abbreviation}
            {location.country ? ` · ${location.country}` : ''}
          </SSText>
        </SSVStack>

        <SSVStack gap="none" style={styles.clock}>
          <SSText size="xl" weight="light">
            {row.time}
            <SSText size="xs" style={styles.faint}>
              {` ${row.meridiem}`}
            </SSText>
          </SSText>
          <SSText
            size="xxs"
            style={row.isOtherDay ? styles.otherDay : styles.faint}
          >
            {row.date}
          </SSText>
        </SSVStack>

        {canRemove && (
          <SSIconButton
            accessibilityLabel={t('converter.time.world.remove', {
              name: location.name
            })}
            accessibilityRole="button"
            hitSlop={HIT_SLOP}
            onPress={() => onRemove(location.id)}
            style={styles.removeButton}
          >
            <SSIconCloseThin
              color={Colors.gray[500]}
              height={ACTION_ICON_SIZE}
              width={ACTION_ICON_SIZE}
            />
          </SSIconButton>
        )}
      </SSHStack>

      <SSHStack gap="none" style={styles.strip}>
        {row.cells.map((cell, column) => (
          <SSPressable
            key={cell.key}
            accessibilityLabel={`${location.name} ${formatHourCellLabel(cell)}`}
            accessibilityRole="button"
            accessibilityState={{ selected: column === targetColumn }}
            onPress={() => onSelectColumn(column)}
            style={[
              styles.cellSlot,
              column === targetColumn && styles.cellSlotTarget
            ]}
          >
            <HourCellView cell={cell} />
          </SSPressable>
        ))}
      </SSHStack>
    </SSVStack>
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
  return (
    <View style={styles.list}>
      {rows.map((row) => (
        <WorldClockLocationRow
          key={row.location.id}
          row={row}
          targetColumn={targetColumn}
          canRemove={canRemove}
          onSelectColumn={onSelectColumn}
          onRemove={onRemove}
          onSetHome={onSetHome}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  cell: {
    alignItems: 'center',
    borderRadius: 2,
    flex: 1,
    justifyContent: 'center'
  },
  cellSlot: {
    borderColor: Colors.transparent,
    borderRadius: 3,
    borderWidth: 1,
    flex: 1,
    height: CELL_HEIGHT,
    padding: 1
  },
  cellSlotTarget: {
    borderColor: Colors.white
  },
  clock: {
    alignItems: 'flex-end'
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
  header: {
    alignItems: 'center'
  },
  homeButton: {
    alignSelf: 'flex-start',
    paddingTop: 3
  },
  list: {
    borderColor: Colors.gray[875],
    borderTopWidth: 1
  },
  meridiem: {
    color: Colors.gray[450]
  },
  otherDay: {
    color: Colors.white
  },
  place: {
    flex: 1
  },
  placeName: {
    color: Colors.white,
    flexShrink: 1
  },
  placeTitle: {
    alignItems: 'baseline'
  },
  removeButton: {
    alignSelf: 'flex-start',
    paddingTop: 3
  },
  row: {
    borderBottomWidth: 1,
    borderColor: Colors.gray[875],
    paddingHorizontal: 20,
    paddingVertical: 14
  },
  strip: {
    gap: 3
  }
})

export default SSWorldClock
