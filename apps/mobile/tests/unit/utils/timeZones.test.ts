import {
  buildHourCells,
  buildHourColumns,
  formatClockDate,
  formatClockTime,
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

  it('formats offset differences in hours', () => {
    expect(formatOffsetDifference(0)).toBe('')
    expect(formatOffsetDifference(300)).toBe('+5')
    expect(formatOffsetDifference(-210)).toBe('−3.5')
    expect(formatOffsetDifference(345)).toBe('+5.75')
  })

  it('lays out a day of home hours that contains the target', () => {
    const { columns, targetColumn } = buildHourColumns(
      'America/New_York',
      SUMMER
    )
    expect(columns).toHaveLength(24)
    expect(targetColumn).toBe(8)
    expect(getOffsetMinutes('America/New_York', columns[0])).toBe(-240)
    expect(columns[0].toISOString()).toBe('2026-06-15T04:00:00.000Z')
  })

  it('marks local day starts and day periods for each row', () => {
    const { columns } = buildHourColumns('America/New_York', SUMMER)
    const tokyo = buildHourCells('Asia/Tokyo', columns)
    expect(tokyo[0].hour).toBe(13)
    expect(tokyo[11].hour).toBe(0)
    expect(tokyo[11].dayStart).toStrictEqual({ day: 16, month: 'JUN' })
    expect(tokyo[11].period).toBe('night')
    expect(tokyo[0].period).toBe('day')

    const delhi = buildHourCells('Asia/Kolkata', columns)
    expect(delhi[0].minute).toBe(30)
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
    expect(
      searchLocations('ushuaia', [], ['America/Argentina/Ushuaia']).map(
        (l) => l.id
      )
    ).toStrictEqual([zoneLocationId('America/Argentina/Ushuaia')])
  })
})
