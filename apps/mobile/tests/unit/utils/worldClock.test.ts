import { zoneLocationId } from '@/utils/timeZones'
import {
  addLocation,
  buildWorldClock,
  getDefaultSelection,
  getEffectiveSelection,
  removeLocation,
  resolveSelection,
  setHome
} from '@/utils/worldClock'

describe('worldClock', () => {
  it('starts from the device zone as home', () => {
    expect(getDefaultSelection('Asia/Tokyo')).toStrictEqual({
      homeId: 'tokyo',
      locationIds: ['tokyo', 'london', 'new-york']
    })
    expect(getDefaultSelection('Pacific/Pago_Pago').homeId).toBe(
      zoneLocationId('Pacific/Pago_Pago')
    )
  })

  it('keeps an edited list and falls back to the defaults when empty', () => {
    const edited = { homeId: 'lima', locationIds: ['lima'] }
    expect(getEffectiveSelection(edited, 'Asia/Tokyo')).toBe(edited)
    expect(
      getEffectiveSelection({ homeId: '', locationIds: [] }, 'Asia/Tokyo')
    ).toStrictEqual(getDefaultSelection('Asia/Tokyo'))
  })

  it('uses the defaults until the list is edited', () => {
    const { home, locations } = resolveSelection(
      { homeId: '', locationIds: [] },
      'Europe/Berlin'
    )
    expect(home.id).toBe('berlin')
    expect(locations.map((l) => l.id)).toStrictEqual([
      'berlin',
      'london',
      'new-york',
      'tokyo'
    ])
  })

  it('skips ids it can no longer resolve', () => {
    const { locations } = resolveSelection(
      { homeId: 'tokyo', locationIds: ['tokyo', 'atlantis'] },
      'UTC'
    )
    expect(locations.map((l) => l.id)).toStrictEqual(['tokyo'])
  })

  it('adds a location once', () => {
    const selection = { homeId: 'tokyo', locationIds: ['tokyo'] }
    expect(addLocation(selection, 'lima').locationIds).toStrictEqual([
      'tokyo',
      'lima'
    ])
    expect(addLocation(selection, 'tokyo')).toBe(selection)
  })

  it('moves home on when home is removed and keeps the last location', () => {
    const selection = { homeId: 'tokyo', locationIds: ['tokyo', 'lima'] }
    expect(removeLocation(selection, 'tokyo')).toStrictEqual({
      homeId: 'lima',
      locationIds: ['lima']
    })
    const single = { homeId: 'lima', locationIds: ['lima'] }
    expect(removeLocation(single, 'lima')).toBe(single)
  })

  it('moves the new home to the top', () => {
    expect(
      setHome({ homeId: 'tokyo', locationIds: ['tokyo', 'lima'] }, 'lima')
    ).toStrictEqual({ homeId: 'lima', locationIds: ['lima', 'tokyo'] })
  })

  it('builds rows aligned on the home day', () => {
    const { locations, home } = resolveSelection(
      { homeId: 'new-york', locationIds: ['new-york', 'tokyo', 'delhi'] },
      'UTC'
    )
    const target = new Date(Date.UTC(2026, 5, 15, 12, 0))
    const { columns, rows, targetColumn } = buildWorldClock(
      locations,
      home,
      target
    )

    expect(columns).toHaveLength(7)
    expect(targetColumn).toBe(3)
    expect(rows.map((row) => row.offsetLabel)).toStrictEqual([
      '',
      '+13',
      '+9.5'
    ])
    expect(rows[0].isHome).toBe(true)
    expect(rows[1]).toMatchObject({
      date: 'Mon, Jun 15',
      isOtherDay: false,
      meridiem: 'pm',
      standardOffsetMinutes: 540,
      time: '9:00'
    })
    expect(rows[2].cells[targetColumn]).toMatchObject({ hour: 17, minute: 30 })
  })
})
