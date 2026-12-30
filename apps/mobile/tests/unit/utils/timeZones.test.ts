import {
  getZoneAbbreviation,
  buildHourCells,
  buildHourColumns,
  formatClockDate,
  formatClockTime,
  formatHourCellLabel,
  formatOffsetDifference,
  getDeviceLocationId,
  getOffsetMinutes,
  getStandardOffsetMinutes,
  resolveLocation,
  searchLocations,
  zoneLocationId
} from '@/utils/timeZones'

const SUMMER = new Date(Date.UTC(2026, 5, 15, 12, 0))
const WINTER = new Date(Date.UTC(2026, 0, 15, 12, 0))

const originalFormatToParts = Intl.DateTimeFormat.prototype.formatToParts

function formatPartsLikeHermes(this: Intl.DateTimeFormat, date?: Date) {
  return originalFormatToParts
    .call(this, date)
    .map((part) =>
      part.type === 'timeZoneName' && part.value.startsWith('GMT')
        ? { ...part, value: 'GMT' }
        : part
    )
}

describe('timeZones', () => {
  it('reads UTC offsets, including daylight saving and half hours', () => {
    expect(getOffsetMinutes('Asia/Tokyo', SUMMER)).toBe(540)
    expect(getOffsetMinutes('America/New_York', SUMMER)).toBe(-240)
    expect(getOffsetMinutes('America/New_York', WINTER)).toBe(-300)
    expect(getOffsetMinutes('Asia/Kolkata', SUMMER)).toBe(330)
    expect(getOffsetMinutes('Asia/Kathmandu', SUMMER)).toBe(345)
  })

  it('finds standard time in both hemispheres', () => {
    expect(getStandardOffsetMinutes('America/New_York', SUMMER)).toBe(-300)
    expect(getStandardOffsetMinutes('Australia/Sydney', SUMMER)).toBe(600)
    expect(getStandardOffsetMinutes('Europe/London', SUMMER)).toBe(0)
  })

  it('formats local clock time and date', () => {
    expect(formatClockTime('Asia/Tokyo', SUMMER)).toStrictEqual({
      meridiem: 'pm',
      time: '9:00'
    })
    expect(
      formatClockTime('UTC', new Date(Date.UTC(2026, 5, 15, 0, 5)))
    ).toStrictEqual({
      meridiem: 'am',
      time: '12:05'
    })
    expect(formatClockDate('Asia/Tokyo', SUMMER)).toBe('Mon, Jun 15')
  })

  it('speaks hour cells like they are shown, minutes only off the hour', () => {
    const base = { dayStart: null, key: 'k', period: 'day' as const }
    expect(formatHourCellLabel({ ...base, hour: 21, minute: 0 })).toBe('9 pm')
    expect(formatHourCellLabel({ ...base, hour: 9, minute: 30 })).toBe(
      '9:30 am'
    )
    expect(formatHourCellLabel({ ...base, hour: 0, minute: 45 })).toBe(
      '12:45 am'
    )
  })

  it('formats offset differences in hours', () => {
    expect(formatOffsetDifference(0)).toBe('')
    expect(formatOffsetDifference(300)).toBe('+5')
    expect(formatOffsetDifference(-210)).toBe('−3.5')
    expect(formatOffsetDifference(345)).toBe('+5.75')
  })

  it('lays out hours around the target on home hour boundaries', () => {
    const target = new Date(Date.UTC(2026, 5, 15, 12, 40))
    const { columns, targetColumn } = buildHourColumns(
      'America/New_York',
      target
    )
    expect(columns).toHaveLength(7)
    expect(targetColumn).toBe(3)
    expect(columns[targetColumn].toISOString()).toBe('2026-06-15T12:00:00.000Z')
    expect(columns[0].toISOString()).toBe('2026-06-15T09:00:00.000Z')
  })

  it('cuts hours on a half-hour home zone boundary', () => {
    const target = new Date(Date.UTC(2026, 5, 15, 12, 10))
    const { columns, targetColumn } = buildHourColumns('Asia/Kolkata', target)
    expect(columns[targetColumn].toISOString()).toBe('2026-06-15T11:30:00.000Z')
  })

  it('marks local day starts and day periods for each row', () => {
    const { columns } = buildHourColumns(
      'America/New_York',
      new Date(Date.UTC(2026, 5, 15, 14, 0))
    )
    const tokyo = buildHourCells('Asia/Tokyo', columns)
    expect(tokyo.map((cell) => cell.hour)).toStrictEqual([
      20, 21, 22, 23, 0, 1, 2
    ])
    expect(tokyo[4].dayStart).toStrictEqual({ day: 16, month: 'JUN' })
    expect(tokyo[4].period).toBe('night')
    expect(tokyo[0].period).toBe('twilight')

    const delhi = buildHourCells('Asia/Kolkata', columns)
    expect(delhi[0].minute).toBe(30)
  })

  it('adds the offset when the engine only names a zone "GMT"', () => {
    const summer = new Date(Date.UTC(2026, 6, 1, 12, 0))
    const winter = new Date(Date.UTC(2026, 0, 1, 12, 0))
    const formatToParts = jest
      .spyOn(Intl.DateTimeFormat.prototype, 'formatToParts')
      .mockImplementation(formatPartsLikeHermes)

    expect(getZoneAbbreviation('Asia/Tokyo', summer)).toBe('GMT+9')
    expect(getZoneAbbreviation('Asia/Kolkata', summer)).toBe('GMT+5:30')
    expect(getZoneAbbreviation('America/Sao_Paulo', summer)).toBe('GMT-3')
    expect(getZoneAbbreviation('Europe/London', summer)).toBe('GMT+1')
    expect(getZoneAbbreviation('Europe/London', winter)).toBe('GMT')
    formatToParts.mockRestore()
  })

  it('keeps the name of a zone that has one', () => {
    expect(
      getZoneAbbreviation(
        'America/New_York',
        new Date(Date.UTC(2026, 0, 1, 12, 0))
      )
    ).toBe('EST')
  })

  it('marks the new day where daylight saving skips midnight', () => {
    const { columns } = buildHourColumns(
      'UTC',
      new Date(Date.UTC(2026, 8, 6, 4, 0))
    )
    const santiago = buildHourCells('America/Santiago', columns)
    expect(santiago.map((cell) => cell.hour)).toStrictEqual([
      21, 22, 23, 1, 2, 3, 4
    ])
    expect(santiago[3].dayStart).toStrictEqual({ day: 6, month: 'SEP' })
    expect(santiago.filter((cell) => cell.dayStart)).toHaveLength(1)
  })

  it('resolves cities and raw IANA zones', () => {
    expect(resolveLocation('tokyo')?.timeZone).toBe('Asia/Tokyo')
    expect(
      resolveLocation(zoneLocationId('America/Argentina/Ushuaia'))
    ).toMatchObject({
      name: 'Ushuaia',
      timeZone: 'America/Argentina/Ushuaia'
    })
    expect(resolveLocation(zoneLocationId('Not/AZone'))).toBeNull()
    expect(resolveLocation('atlantis')).toBeNull()
  })

  it('maps the device zone to a city when one matches', () => {
    expect(getDeviceLocationId('Asia/Tokyo')).toBe('tokyo')
    expect(getDeviceLocationId('Pacific/Pago_Pago')).toBe(
      zoneLocationId('Pacific/Pago_Pago')
    )
  })

  it('searches places, countries and zones, skipping ones already added', () => {
    expect(searchLocations('', [])).toStrictEqual([])
    expect(searchLocations('sao', []).map((l) => l.id)).toStrictEqual([
      'sao-paulo',
      'brasilia',
      'rio-de-janeiro'
    ])
    expect(searchLocations('japan', []).map((l) => l.id)).toStrictEqual([
      'tokyo'
    ])
    expect(searchLocations('tokyo', ['tokyo'])).toStrictEqual([])
    expect(searchLocations('tokyo', ['tokyo'], ['Asia/Tokyo'])).toStrictEqual(
      []
    )
    expect(
      searchLocations('ushuaia', [], ['America/Argentina/Ushuaia']).map(
        (l) => l.id
      )
    ).toStrictEqual([zoneLocationId('America/Argentina/Ushuaia')])
  })
})
