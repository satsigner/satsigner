// Real nostr-tools: participants are checked by decoding real npubs.
jest.mock<typeof import('nostr-tools')>('nostr-tools', () =>
  jest.requireActual('nostr-tools')
)

import { nip19 } from 'nostr-tools'

import { MS_PER_SECOND } from '@/constants/time'
import type {
  NostrCalendarEventDraft,
  NostrCalendarRsvp
} from '@/types/models/NostrCalendar'
import {
  applyPublishedCalendarEvent,
  buildCalendarData,
  buildCalendarDeletionTemplate,
  buildCalendarEventTemplate,
  buildCalendarTemplate,
  buildMonthGrid,
  buildRsvpTemplate,
  CALENDAR_HOUR_OPTIONS,
  CALENDAR_MINUTE_OPTIONS,
  draftFromCalendarEvent,
  emptyCalendarEventDraft,
  findCalendarEvent,
  findOwnRsvp,
  formatCalendarEventDays,
  formatDateKeyLabel,
  formatDayTitle,
  formatTimeKey,
  getCalendarRequests,
  getDeletionFilters,
  getEventDayKeys,
  getPickerMonth,
  getReferencedEventFilters,
  getVisibleCalendarEvents,
  groupEventsByDay,
  isCalendarEventPast,
  parseCalendar,
  parseCalendarDate,
  parseCalendarEvent,
  parseCalendarRsvp,
  parseTimeKey,
  shiftMonth,
  summarizeRsvps,
  toggleCalendarEvent,
  zonedTimeToUnix
} from '@/utils/nostrCalendar'

describe('parseCalendarDate', () => {
  it('reads NIP-52 dates as UTC midnight', () => {
    expect(parseCalendarDate('2026-11-20')).toBe(
      Date.UTC(2026, 10, 20) / MS_PER_SECOND
    )
  })

  it('reads unix seconds written by other clients', () => {
    expect(parseCalendarDate('1795000000')).toBe(1_795_000_000)
    expect(parseCalendarDate('-86400')).toBe(-86_400)
  })

  it('rejects missing, malformed and impossible dates', () => {
    expect(parseCalendarDate(undefined)).toBeNull()
    expect(parseCalendarDate('')).toBeNull()
    expect(parseCalendarDate('20 Nov 2026')).toBeNull()
    expect(parseCalendarDate('2026-13-01')).toBeNull()
    expect(parseCalendarDate('2026-02-30')).toBeNull()
    expect(parseCalendarDate('9'.repeat(400))).toBeNull()
    expect(parseCalendarDate('9999999999999999')).toBeNull()
  })

  it('keeps years below 100', () => {
    const date = new Date(0)
    date.setUTCFullYear(99, 0, 1)
    expect(parseCalendarDate('0099-01-01')).toBe(date.getTime() / MS_PER_SECOND)
  })
})

// Built at runtime so linters don't flag a script URL literal.
const UNSAFE_URL = ['javascript', 'alert(1)'].join(':')
const ME = '7e7e9c42a91bfef19fa929e5fda1b72e0ebc1a4c1141673e2794234d86addf4e'
const ALICE = 'a1f3c5d7e9b2a4c6e8f0a1b3c5d7e9f1a2b4c6d8e0f2a4b6c8d0e2f4a6b8c0d2'
const DAY = 86_400

function raw(
  kind: number,
  tags: string[][],
  {
    content = '',
    createdAt = 100,
    id = 'a'.repeat(64),
    pubkey = ME
  }: { content?: string; createdAt?: number; id?: string; pubkey?: string } = {}
) {
  return { content, created_at: createdAt, id, kind, pubkey, tags }
}

function draft(changes: Partial<NostrCalendarEventDraft> = {}) {
  return {
    ...emptyCalendarEventDraft({
      dTag: 'evt',
      startDate: '2026-11-20',
      timezone: 'UTC'
    }),
    title: 'Meetup',
    ...changes
  }
}

describe('parseCalendarEvent', () => {
  it('reads a date-based event with every NIP-52 tag', () => {
    const event = parseCalendarEvent(
      raw(
        31_922,
        [
          ['d', 'trip'],
          ['title', 'Trip'],
          ['start', '2026-11-20'],
          ['end', '2026-11-23'],
          ['location', 'Riga'],
          ['location', 'Room 2'],
          ['p', ALICE, 'wss://relay', 'host'],
          ['p', 'not-a-pubkey'],
          ['t', 'travel'],
          ['r', 'https://example.com'],
          ['r', UNSAFE_URL],
          ['image', 'ftp://x'],
          ['a', `31924:${ME}:work`],
          ['a', '1:abc:def']
        ],
        { content: 'Notes' }
      )
    )
    expect(event).toMatchObject({
      allDay: true,
      calendarCoordinates: [`31924:${ME}:work`],
      coordinate: `31922:${ME}:trip`,
      description: 'Notes',
      end: Date.UTC(2026, 10, 23) / MS_PER_SECOND,
      hashtags: ['travel'],
      locations: ['Riga', 'Room 2'],
      participants: [{ pubkey: ALICE, relay: 'wss://relay', role: 'host' }],
      references: ['https://example.com'],
      start: Date.UTC(2026, 10, 20) / MS_PER_SECOND,
      title: 'Trip'
    })
    expect(event?.image).toBeUndefined()
  })

  it('reads a time-based event and its time zones', () => {
    const event = parseCalendarEvent(
      raw(31_923, [
        ['d', 'call'],
        ['name', 'Old name tag'],
        ['start', '1795000000'],
        ['end', '1795003600'],
        ['start_tzid', 'Europe/Lisbon']
      ])
    )
    expect(event).toMatchObject({
      allDay: false,
      end: 1_795_003_600,
      endTzid: 'Europe/Lisbon',
      start: 1_795_000_000,
      startTzid: 'Europe/Lisbon',
      title: 'Old name tag'
    })
  })

  it('keeps each repeated location, link, hashtag and participant once', () => {
    const event = parseCalendarEvent(
      raw(31_922, [
        ['d', 'dup'],
        ['start', '2026-11-20'],
        ['location', 'Riga'],
        ['location', 'Riga'],
        ['r', 'https://example.com'],
        ['r', 'https://example.com'],
        ['t', 'travel'],
        ['t', 'travel'],
        ['p', ALICE, '', 'host'],
        ['p', ALICE.toUpperCase()]
      ])
    )
    expect(event).toMatchObject({
      hashtags: ['travel'],
      locations: ['Riga'],
      participants: [{ pubkey: ALICE, role: 'host' }],
      references: ['https://example.com']
    })
  })

  it('drops an end that is not after the start', () => {
    const event = parseCalendarEvent(
      raw(31_923, [
        ['d', 'x'],
        ['start', '100'],
        ['end', '50']
      ])
    )
    expect(event?.start).toBe(100)
    expect(event?.end).toBeUndefined()
  })

  it('rejects events without d or start, and other kinds', () => {
    expect(
      parseCalendarEvent(raw(31_922, [['start', '2026-11-20']]))
    ).toBeNull()
    expect(parseCalendarEvent(raw(31_922, [['d', 'x']]))).toBeNull()
    expect(
      parseCalendarEvent(
        raw(31_923, [
          ['d', 'x'],
          ['start', '2026-11-20']
        ])
      )
    ).toBeNull()
    expect(parseCalendarEvent(raw(1, [['d', 'x']]))).toBeNull()
  })
})

describe('parseCalendar and parseCalendarRsvp', () => {
  it('keeps only calendar event coordinates in a calendar', () => {
    const calendar = parseCalendar(
      raw(31_924, [
        ['d', 'work'],
        ['title', 'Work'],
        ['a', `31923:${ALICE}:call`],
        ['a', `31923:${ALICE}:call`],
        ['a', `30023:${ALICE}:article`]
      ])
    )
    expect(calendar?.eventCoordinates).toStrictEqual([`31923:${ALICE}:call`])
  })

  it('ignores free/busy on a declined RSVP', () => {
    const rsvp = parseCalendarRsvp(
      raw(31_925, [
        ['d', 'r'],
        ['a', `31923:${ALICE}:call`],
        ['status', 'declined'],
        ['fb', 'busy']
      ])
    )
    expect(rsvp?.status).toBe('declined')
    expect(rsvp?.freeBusy).toBeUndefined()
  })

  it('rejects RSVPs with an unknown status', () => {
    expect(
      parseCalendarRsvp(
        raw(31_925, [
          ['d', 'r'],
          ['a', `31923:${ALICE}:call`],
          ['status', 'maybe']
        ])
      )
    ).toBeNull()
  })
})

describe('buildCalendarData', () => {
  const v1 = raw(
    31_922,
    [
      ['d', 'a'],
      ['title', 'Old'],
      ['start', '2026-11-20']
    ],
    { createdAt: 100, id: '1'.repeat(64) }
  )
  const v2 = raw(
    31_922,
    [
      ['d', 'a'],
      ['title', 'New'],
      ['start', '2026-11-21']
    ],
    { createdAt: 200, id: '2'.repeat(64) }
  )

  it('keeps the newest revision of each addressable event', () => {
    const data = buildCalendarData({
      deletions: [],
      foreign: [],
      own: [v2, v1],
      ownPubkey: ME
    })
    expect(data.events.map((event) => event.title)).toStrictEqual(['New'])
  })

  it('hides revisions deleted by coordinate up to the deletion time', () => {
    const deletion = {
      created_at: 150,
      pubkey: ME,
      tags: [['a', `31922:${ME}:a`]]
    }
    const onlyOld = buildCalendarData({
      deletions: [deletion],
      foreign: [],
      own: [v1],
      ownPubkey: ME
    })
    expect(onlyOld.events).toHaveLength(0)
    const withNew = buildCalendarData({
      deletions: [deletion],
      foreign: [],
      own: [v1, v2],
      ownPubkey: ME
    })
    expect(withNew.events.map((event) => event.title)).toStrictEqual(['New'])
  })

  it('ignores deletions by anyone but the author', () => {
    const data = buildCalendarData({
      deletions: [
        { created_at: 999, pubkey: ALICE, tags: [['a', `31922:${ME}:a`]] },
        { created_at: 999, pubkey: ALICE, tags: [['e', v2.id]] }
      ],
      foreign: [],
      own: [v2],
      ownPubkey: ME
    })
    expect(data.events).toHaveLength(1)
  })

  it('splits invites from requests to join own calendars', () => {
    const calendar = raw(31_924, [
      ['d', 'work'],
      ['title', 'Work']
    ])
    const invite = raw(
      31_923,
      [
        ['d', 'call'],
        ['start', '100'],
        ['p', ME]
      ],
      { pubkey: ALICE }
    )
    const request = raw(
      31_923,
      [
        ['d', 'hack'],
        ['start', '200'],
        ['a', `31924:${ME}:work`]
      ],
      { id: 'b'.repeat(64), pubkey: ALICE }
    )
    const data = buildCalendarData({
      deletions: [],
      foreign: [invite, request],
      own: [calendar],
      ownPubkey: ME
    })
    expect(data.invites.map((event) => event.dTag)).toStrictEqual(['call'])
    expect(data.requests.map((event) => event.dTag)).toStrictEqual(['hack'])
    const accepted = applyPublishedCalendarEvent(
      data,
      raw(
        31_924,
        [
          ['d', 'work'],
          ['title', 'Work'],
          ['a', `31923:${ALICE}:hack`]
        ],
        { createdAt: 300, id: 'c'.repeat(64) }
      )
    )
    expect(accepted.requests).toHaveLength(0)
    // The calendar lists it now, so it shows there, but not in the full view.
    expect(
      getVisibleCalendarEvents(accepted, `31924:${ME}:work`).map(
        (event) => event.dTag
      )
    ).toStrictEqual(['hack'])
    expect(
      getVisibleCalendarEvents(accepted).map((event) => event.dTag)
    ).toStrictEqual(['call'])
  })
})

describe('calendar references', () => {
  const listing = raw(31_924, [
    ['d', 'work'],
    ['title', 'Work'],
    ['a', `31923:${ALICE}:one`],
    ['a', `31923:${ALICE}:two`],
    ['a', `31922:${ALICE}:three`],
    ['a', `31923:${ME}:mine`]
  ])

  it('asks for events by others that own calendars list, by kind', () => {
    expect(getReferencedEventFilters([listing], ME, [], 200)).toStrictEqual([
      { '#d': ['one', 'two'], authors: [ALICE], kinds: [31_923] },
      { '#d': ['three'], authors: [ALICE], kinds: [31_922] }
    ])
  })

  it('batches every listed author and d tag instead of dropping any', () => {
    const BOB = 'b'.repeat(64)
    const CAROL = 'c'.repeat(64)
    const crowded = raw(31_924, [
      ['d', 'crowded'],
      ['a', `31923:${ALICE}:one`],
      ['a', `31923:${BOB}:two`],
      ['a', `31923:${CAROL}:three`]
    ])
    expect(getReferencedEventFilters([crowded], ME, [], 2)).toStrictEqual([
      { '#d': ['one', 'two'], authors: [ALICE, BOB], kinds: [31_923] },
      { '#d': ['three'], authors: [ALICE, BOB], kinds: [31_923] },
      { '#d': ['one', 'two'], authors: [CAROL], kinds: [31_923] },
      { '#d': ['three'], authors: [CAROL], kinds: [31_923] }
    ])
  })

  it('ignores deleted calendars', () => {
    const deletion = {
      created_at: 200,
      pubkey: ME,
      tags: [['a', `31924:${ME}:work`]]
    }
    expect(
      getReferencedEventFilters([listing], ME, [deletion], 200)
    ).toStrictEqual([])
  })

  it('finds an event under its other kind after switching all-day', () => {
    const data = buildCalendarData({
      deletions: [],
      foreign: [],
      own: [
        raw(31_923, [
          ['d', 'evt'],
          ['title', 'Timed now'],
          ['start', '1800000000']
        ])
      ],
      ownPubkey: ME
    })
    expect(findCalendarEvent(data, `31922:${ME}:evt`)?.title).toBe('Timed now')
    expect(findCalendarEvent(data, `31922:${ME}:other`)).toBeUndefined()
  })

  it("never swaps in another author's event of the other kind", () => {
    const data = buildCalendarData({
      deletions: [],
      foreign: [
        raw(
          31_923,
          [
            ['d', 'weekly'],
            ['title', 'Weekly call'],
            ['start', '1800000000'],
            ['p', ME]
          ],
          { pubkey: ALICE }
        )
      ],
      own: [],
      ownPubkey: ME
    })
    expect(findCalendarEvent(data, `31922:${ALICE}:weekly`)).toBeUndefined()
    expect(findCalendarEvent(data, `31923:${ALICE}:weekly`)?.title).toBe(
      'Weekly call'
    )
  })
})

describe('getCalendarRequests', () => {
  it('lists each own calendar a request asks to join and does not list it yet', () => {
    const data = buildCalendarData({
      deletions: [],
      foreign: [
        raw(
          31_922,
          [
            ['d', 'hack'],
            ['title', 'Hack day'],
            ['start', '2026-11-20'],
            ['a', `31924:${ME}:work`],
            ['a', `31924:${ME}:home`]
          ],
          { pubkey: ALICE }
        )
      ],
      own: [
        raw(31_924, [
          ['d', 'work'],
          ['title', 'Work']
        ]),
        raw(
          31_924,
          [
            ['d', 'home'],
            ['title', 'Home'],
            ['a', `31922:${ALICE}:hack`]
          ],
          { id: 'b'.repeat(64) }
        )
      ],
      ownPubkey: ME
    })
    const requests = getCalendarRequests(data, 'UTC')
    expect(requests.map((request) => request.calendar.dTag)).toStrictEqual([
      'work'
    ])
    expect(requests[0].whenLabel).toBe(formatDayTitle('2026-11-20'))
  })
})

describe('formatCalendarEventDays', () => {
  const NOV_20 = Date.UTC(2026, 10, 20) / MS_PER_SECOND

  it('names one day without times', () => {
    expect(
      formatCalendarEventDays(
        { allDay: false, end: NOV_20 + 11 * 3600, start: NOV_20 + 10 * 3600 },
        'UTC'
      )
    ).toBe(formatDayTitle('2026-11-20'))
  })

  it('names the first and last day, with an exclusive end', () => {
    expect(
      formatCalendarEventDays(
        { allDay: true, end: NOV_20 + 3 * DAY, start: NOV_20 },
        'UTC'
      )
    ).toBe(`${formatDayTitle('2026-11-20')} → ${formatDayTitle('2026-11-22')}`)
    expect(
      formatCalendarEventDays(
        { allDay: true, end: NOV_20 + DAY, start: NOV_20 },
        'UTC'
      )
    ).toBe(formatDayTitle('2026-11-20'))
  })
})

describe('getDeletionFilters', () => {
  it('asks for deletions by coordinate and id, by the authors only', () => {
    const event = raw(31_923, [['d', 'evt']], { id: 'e'.repeat(64) })
    expect(getDeletionFilters([event], 200)).toStrictEqual([
      { '#a': [`31923:${ME}:evt`], authors: [ME] },
      { '#e': ['e'.repeat(64)], authors: [ME] }
    ])
  })

  it('splits long lists into batches instead of dropping targets', () => {
    const events = ['one', 'two', 'three'].map((dTag, index) =>
      raw(31_925, [['d', dTag]], {
        id: String(index).repeat(64),
        pubkey: index === 2 ? ALICE : ME
      })
    )
    expect(getDeletionFilters(events, 2)).toStrictEqual([
      {
        '#a': [`31925:${ME}:one`, `31925:${ME}:two`],
        authors: [ME, ALICE]
      },
      { '#a': [`31925:${ALICE}:three`], authors: [ME, ALICE] },
      { '#e': ['0'.repeat(64), '1'.repeat(64)], authors: [ME, ALICE] },
      { '#e': ['2'.repeat(64)], authors: [ME, ALICE] }
    ])
  })

  it('needs no lookup without events', () => {
    expect(getDeletionFilters([], 200)).toStrictEqual([])
  })
})

describe('summarizeRsvps', () => {
  it("counts each author's newest answer once", () => {
    const base = {
      coordinate: 'c',
      dTag: 'd',
      eventCoordinate: 'e',
      id: 'i',
      note: ''
    }
    expect(
      summarizeRsvps([
        { ...base, createdAt: 1, pubkey: ME, status: 'tentative' },
        { ...base, createdAt: 2, pubkey: ME, status: 'accepted' },
        { ...base, createdAt: 1, pubkey: ALICE, status: 'declined' }
      ])
    ).toStrictEqual({ accepted: 1, declined: 1, tentative: 0 })
  })

  it('breaks a timestamp tie by the lowest id, like findOwnRsvp', () => {
    const base = { coordinate: 'c', dTag: 'd', eventCoordinate: 'e', note: '' }
    const rsvps = [
      { ...base, createdAt: 5, id: 'b', pubkey: ME, status: 'declined' },
      { ...base, createdAt: 5, id: 'a', pubkey: ME, status: 'accepted' }
    ] satisfies NostrCalendarRsvp[]
    expect(summarizeRsvps(rsvps)).toStrictEqual({
      accepted: 1,
      declined: 0,
      tentative: 0
    })
    expect(findOwnRsvp(rsvps, 'e', ME)?.status).toBe('accepted')
  })
})

describe('buildCalendarEventTemplate', () => {
  it('writes an exclusive end date for all-day events', () => {
    const result = buildCalendarEventTemplate(draft({ endDate: '2026-11-22' }))
    expect(result.ok && result.template.kind).toBe(31_922)
    expect(result.ok && result.template.tags).toStrictEqual(
      expect.arrayContaining([
        ['d', 'evt'],
        ['title', 'Meetup'],
        ['start', '2026-11-20'],
        ['end', '2026-11-23']
      ])
    )
  })

  it('writes unix times, the time zone and D tags for timed events', () => {
    const result = buildCalendarEventTemplate(
      draft({
        allDay: false,
        endDate: '2026-11-21',
        endTime: '01:00',
        startTime: '23:00',
        timezone: 'Europe/Lisbon'
      })
    )
    if (!result.ok) {
      throw new Error(result.error)
    }
    const start = Date.UTC(2026, 10, 20, 23) / MS_PER_SECOND
    expect(result.template.kind).toBe(31_923)
    expect(result.template.tags).toStrictEqual(
      expect.arrayContaining([
        ['start', String(start)],
        ['end', String(start + 2 * 3600)],
        ['start_tzid', 'Europe/Lisbon'],
        ['D', String(Math.floor(start / DAY))],
        ['D', String(Math.floor(start / DAY) + 1)]
      ])
    )
  })

  it('converts wall-clock time across a DST offset', () => {
    expect(zonedTimeToUnix('2026-07-01', '12:00', 'Europe/Lisbon')).toBe(
      Date.UTC(2026, 6, 1, 11) / MS_PER_SECOND
    )
    expect(zonedTimeToUnix('2026-01-01', '12:00', 'America/New_York')).toBe(
      Date.UTC(2026, 0, 1, 17) / MS_PER_SECOND
    )
  })

  it('rejects a wall time skipped by a DST change', () => {
    expect(
      zonedTimeToUnix('2026-03-08', '02:30', 'America/New_York')
    ).toBeNull()
    expect(
      buildCalendarEventTemplate(
        draft({
          allDay: false,
          startDate: '2026-03-08',
          startTime: '02:30',
          timezone: 'America/New_York'
        })
      )
    ).toStrictEqual({ error: 'invalidStartTime', ok: false })
  })

  it('keeps the second of two equal wall times through an unrelated edit', () => {
    const secondOneThirty = Date.UTC(2026, 10, 1, 6, 30) / MS_PER_SECOND
    const event = parseCalendarEvent(
      raw(31_923, [
        ['d', 'late'],
        ['title', 'Late'],
        ['start', String(secondOneThirty)],
        ['start_tzid', 'America/New_York']
      ])
    )
    if (!event) {
      throw new Error('not parsed')
    }
    const edited = {
      ...draftFromCalendarEvent(event, 'UTC'),
      title: 'Later'
    }
    expect(edited.startTime).toBe('01:30')
    const result = buildCalendarEventTemplate(edited)
    expect(result.ok && result.template.tags).toStrictEqual(
      expect.arrayContaining([['start', String(secondOneThirty)]])
    )
    const moved = buildCalendarEventTemplate({ ...edited, startTime: '01:45' })
    expect(moved.ok && moved.template.tags).toStrictEqual(
      expect.arrayContaining([
        ['start', String(Date.UTC(2026, 10, 1, 5, 45) / MS_PER_SECOND)]
      ])
    )
  })

  it('opens an event with an unknown zone in the device zone', () => {
    const event = parseCalendarEvent(
      raw(31_923, [
        ['d', 'mars'],
        ['title', 'Mars'],
        ['start', '1800000000'],
        ['start_tzid', 'Mars/Olympus']
      ])
    )
    if (!event) {
      throw new Error('not parsed')
    }
    expect(draftFromCalendarEvent(event, 'Europe/Lisbon').timezone).toBe(
      'Europe/Lisbon'
    )
  })

  it('keeps relay hints and roles of participants still listed', () => {
    const BOB = 'b'.repeat(64)
    const event = parseCalendarEvent(
      raw(31_922, [
        ['d', 'party'],
        ['title', 'Party'],
        ['start', '2026-11-20'],
        ['p', ALICE, 'wss://relay.example', 'host'],
        ['p', BOB, '', 'guest']
      ])
    )
    if (!event) {
      throw new Error('not parsed')
    }
    const edited = draftFromCalendarEvent(event, 'UTC')
    const result = buildCalendarEventTemplate({
      ...edited,
      participants: `${edited.participants}\n${ME}`
    })
    expect(
      result.ok && result.template.tags.filter(([name]) => name === 'p')
    ).toStrictEqual([
      ['p', ALICE, 'wss://relay.example', 'host'],
      ['p', BOB, '', 'guest'],
      ['p', ME]
    ])
  })

  it('keeps calendars that list the event picked when editing', () => {
    const event = parseCalendarEvent(
      raw(31_922, [
        ['d', 'trip'],
        ['title', 'Trip'],
        ['start', '2026-11-20'],
        ['a', `31924:${ME}:home`]
      ])
    )
    const listing = parseCalendar(
      raw(31_924, [
        ['d', 'work'],
        ['a', `31922:${ME}:trip`]
      ])
    )
    const unrelated = parseCalendar(raw(31_924, [['d', 'misc']]))
    if (!event || !listing || !unrelated) {
      throw new Error('not parsed')
    }
    expect(
      draftFromCalendarEvent(event, 'UTC', [listing, unrelated])
        .calendarCoordinates
    ).toStrictEqual([`31924:${ME}:home`, `31924:${ME}:work`])
  })

  it('normalises participants, hashtags and links', () => {
    const result = buildCalendarEventTemplate(
      draft({
        hashtags: '#Bitcoin, meetup',
        participants: `${nip19.npubEncode(ALICE)}\n${ALICE}`,
        references: 'https://a.example\nhttps://a.example'
      })
    )
    expect(result.ok && result.template.tags).toStrictEqual(
      expect.arrayContaining([
        ['p', ALICE],
        ['t', 'bitcoin'],
        ['t', 'meetup'],
        ['r', 'https://a.example']
      ])
    )
    const pTags = result.ok
      ? result.template.tags.filter((tag) => tag[0] === 'p')
      : []
    expect(pTags).toHaveLength(1)
  })

  it.each([
    [{ title: '  ' }, 'titleRequired'],
    [{ startDate: '2026-02-30' }, 'invalidStartDate'],
    [{ endDate: '2026-11-19' }, 'endBeforeStart'],
    [{ allDay: false, startTime: '25:00' }, 'invalidStartTime'],
    [
      { allDay: false, startTime: '09:00', timezone: 'New York' },
      'invalidTimezone'
    ],
    [{ allDay: false, endTime: '08:00', startTime: '09:00' }, 'endBeforeStart'],
    [
      { allDay: false, endDate: '2026-11-21', startTime: '09:00' },
      'endTimeRequired'
    ],
    [{ participants: 'npub1nope' }, 'invalidParticipant'],
    [{ image: UNSAFE_URL }, 'invalidImage'],
    [{ references: 'file:///etc/passwd' }, 'invalidLink']
  ] as const)('rejects %j with %s', (changes, error) => {
    expect(buildCalendarEventTemplate(draft(changes))).toStrictEqual({
      error,
      ok: false
    })
  })

  it('round-trips an event through the edit draft', () => {
    const result = buildCalendarEventTemplate(
      draft({
        allDay: false,
        endTime: '10:30',
        locations: 'Lisbon',
        startTime: '09:00',
        timezone: 'Europe/Lisbon'
      })
    )
    if (!result.ok) {
      throw new Error(result.error)
    }
    const event = parseCalendarEvent({
      ...result.template,
      created_at: 1,
      id: 'f'.repeat(64),
      pubkey: ME
    })
    if (!event) {
      throw new Error('not parsed')
    }
    expect(draftFromCalendarEvent(event, 'UTC')).toMatchObject({
      endDate: '',
      endTime: '10:30',
      locations: 'Lisbon',
      startDate: '2026-11-20',
      startTime: '09:00',
      timezone: 'Europe/Lisbon'
    })
  })
})

describe('other templates', () => {
  const event = {
    coordinate: `31923:${ALICE}:call`,
    id: 'e'.repeat(64),
    pubkey: ALICE
  }

  it('builds an RSVP that replaces earlier answers to the same event', () => {
    expect(
      buildRsvpTemplate({
        event,
        freeBusy: 'busy',
        note: ' ok ',
        status: 'accepted'
      })
    ).toStrictEqual({
      content: 'ok',
      kind: 31_925,
      tags: [
        ['d', event.coordinate],
        ['a', event.coordinate],
        ['e', event.id],
        ['p', ALICE],
        ['status', 'accepted'],
        ['fb', 'busy']
      ]
    })
    const declined = buildRsvpTemplate({
      event,
      freeBusy: 'busy',
      note: '',
      status: 'declined'
    })
    expect(declined.tags.some((tag) => tag[0] === 'fb')).toBe(false)
  })

  it('deletes by coordinate and id', () => {
    expect(
      buildCalendarDeletionTemplate({ ...event, kind: 31_923 }).tags
    ).toStrictEqual([
      ['a', event.coordinate],
      ['e', event.id],
      ['k', '31923']
    ])
  })

  it('builds a calendar with unique event references', () => {
    const result = buildCalendarTemplate({
      dTag: 'work',
      description: '',
      eventCoordinates: [event.coordinate, event.coordinate],
      title: 'Work'
    })
    expect(result.ok && result.template.tags).toStrictEqual([
      ['d', 'work'],
      ['title', 'Work'],
      ['a', event.coordinate]
    ])
  })

  it('updates the events of a calendar another client left untitled', () => {
    const untitled = parseCalendar(raw(31_924, [['d', 'misc']]))
    expect(untitled).not.toBeNull()
    const result = untitled
      ? toggleCalendarEvent(untitled, event.coordinate, true)
      : undefined
    expect(result?.ok && result.template.tags).toStrictEqual([
      ['d', 'misc'],
      ['a', event.coordinate]
    ])
  })
})

describe('month grid and day grouping', () => {
  it('builds six weeks starting on Sunday', () => {
    const grid = buildMonthGrid({ month: 11, year: 2026 })
    expect(grid).toHaveLength(42)
    expect(grid[0]).toStrictEqual({
      dateKey: '2026-11-01',
      day: 1,
      inMonth: true
    })
    expect(grid.at(-1)?.inMonth).toBe(false)
  })

  it('wraps months across years', () => {
    expect(shiftMonth({ month: 12, year: 2026 }, 1)).toStrictEqual({
      month: 1,
      year: 2027
    })
    expect(shiftMonth({ month: 1, year: 2026 }, -1)).toStrictEqual({
      month: 12,
      year: 2025
    })
  })

  it('places all-day events on their UTC days, end exclusive', () => {
    const start = Date.UTC(2026, 10, 20) / MS_PER_SECOND
    expect(
      getEventDayKeys(
        { allDay: true, end: start + 2 * DAY, start },
        'Asia/Tokyo'
      )
    ).toStrictEqual(['2026-11-20', '2026-11-21'])
  })

  it('places timed events on local days', () => {
    const start = Date.UTC(2026, 10, 20, 23, 30) / MS_PER_SECOND
    expect(
      getEventDayKeys({ allDay: false, end: start + 3600, start }, 'Asia/Tokyo')
    ).toStrictEqual(['2026-11-21'])
    const event = parseCalendarEvent(
      raw(31_923, [
        ['d', 'x'],
        ['start', String(start)]
      ])
    )
    expect(
      groupEventsByDay(event ? [event] : [], 'UTC').get('2026-11-20')
    ).toHaveLength(1)
  })

  it('treats an all-day event as past only after its last day', () => {
    const start = Date.UTC(2026, 10, 20) / MS_PER_SECOND
    expect(isCalendarEventPast({ allDay: true, start }, start + 3600)).toBe(
      false
    )
    expect(isCalendarEventPast({ allDay: true, start }, start + DAY)).toBe(true)
  })
})

describe('picker helpers', () => {
  it('lists every hour and minute, zero padded', () => {
    expect(CALENDAR_HOUR_OPTIONS).toHaveLength(24)
    expect(CALENDAR_HOUR_OPTIONS[0]).toBe('00')
    expect(CALENDAR_HOUR_OPTIONS.at(-1)).toBe('23')
    expect(CALENDAR_MINUTE_OPTIONS).toHaveLength(60)
    expect(CALENDAR_MINUTE_OPTIONS.at(-1)).toBe('59')
  })

  it('reads and writes HH:MM', () => {
    expect(parseTimeKey('09:05')).toStrictEqual({ hours: 9, minutes: 5 })
    expect(parseTimeKey('24:00')).toBeNull()
    expect(parseTimeKey('')).toBeNull()
    expect(formatTimeKey(7, 3)).toBe('07:03')
  })

  it('labels only real dates', () => {
    expect(formatDateKeyLabel('2026-11-20')).toBeTruthy()
    expect(formatDateKeyLabel('')).toBeUndefined()
    expect(formatDateKeyLabel('2026-02-30')).toBeUndefined()
  })

  it('opens on the value month, else the fallback month', () => {
    expect(getPickerMonth('2026-03-10', '2026-11-25')).toStrictEqual({
      month: 3,
      year: 2026
    })
    expect(getPickerMonth('', '2026-11-25')).toStrictEqual({
      month: 11,
      year: 2026
    })
  })
})
