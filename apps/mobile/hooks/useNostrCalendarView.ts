import { useState } from 'react'

import type {
  NostrCalendarData,
  NostrCalendarEvent,
  NostrCalendarRsvpStatus
} from '@/types/models/NostrCalendar'
import {
  buildMonthGrid,
  byNewestRevision,
  formatCalendarEventDays,
  formatCalendarEventTime,
  formatDayTitle,
  formatMonthTitle,
  getDateKey,
  getDeviceTimezone,
  getMonthOfDateKey,
  getVisibleCalendarEvents,
  groupEventsByDay,
  isCalendarEventPast,
  shiftMonth
} from '@/utils/nostrCalendar'
import { nowInSeconds } from '@/utils/time'

type NostrCalendarViewMode = 'agenda' | 'month'

type CalendarRowItem = {
  dateLabel?: string
  event: NostrCalendarEvent
  invited: boolean
  past: boolean
  rsvpStatus?: NostrCalendarRsvpStatus
  timeLabel: string
}

function buildRows(
  events: NostrCalendarEvent[],
  data: NostrCalendarData,
  ownPubkey: string,
  timezone: string,
  withDate: boolean
): CalendarRowItem[] {
  const now = nowInSeconds()
  // Other clients give each answer a new `d` tag; the newest one must win,
  // so it goes last into the map.
  const rsvpByEvent = new Map(
    data.rsvps
      .toSorted(byNewestRevision)
      .toReversed()
      .map((rsvp) => [rsvp.eventCoordinate, rsvp.status])
  )
  return events.map((event) => {
    const status = rsvpByEvent.get(event.coordinate)
    return {
      ...(withDate
        ? { dateLabel: formatCalendarEventDays(event, timezone) }
        : {}),
      event,
      invited: event.pubkey !== ownPubkey,
      past: isCalendarEventPast(event, now),
      ...(status ? { rsvpStatus: status } : {}),
      timeLabel: formatCalendarEventTime(event, timezone)
    }
  })
}

/** Month grid, selected day, agenda and calendar filter for the screen. */
function useNostrCalendarView(data: NostrCalendarData, ownPubkey: string) {
  const [timezone] = useState(getDeviceTimezone)
  const [todayKey] = useState(() => getDateKey(nowInSeconds(), timezone))
  const [selectedKey, setSelectedKey] = useState(todayKey)
  const [month, setMonth] = useState(() => getMonthOfDateKey(todayKey))
  const [mode, setMode] = useState<NostrCalendarViewMode>('month')
  const [calendarFilter, setCalendarFilter] = useState<string>()

  const activeFilter = data.calendars.some(
    (calendar) => calendar.coordinate === calendarFilter
  )
    ? calendarFilter
    : undefined
  const visible = getVisibleCalendarEvents(data, activeFilter)
  const byDay = groupEventsByDay(visible, timezone)
  const eventCounts = new Map(
    [...byDay].map(([key, events]) => [key, events.length])
  )
  const dayRows = buildRows(
    byDay.get(selectedKey) ?? [],
    data,
    ownPubkey,
    timezone,
    false
  )
  const todayMonth = getMonthOfDateKey(todayKey)
  const showToday =
    selectedKey !== todayKey ||
    month.month !== todayMonth.month ||
    month.year !== todayMonth.year
  const now = nowInSeconds()
  const upcoming = visible.filter((event) => !isCalendarEventPast(event, now))
  const past = visible
    .filter((event) => isCalendarEventPast(event, now))
    .toReversed()

  function handleSelectDay(dateKey: string) {
    setSelectedKey(dateKey)
    setMonth(getMonthOfDateKey(dateKey))
  }

  function handlePreviousMonth() {
    setMonth((current) => shiftMonth(current, -1))
  }

  function handleNextMonth() {
    setMonth((current) => shiftMonth(current, 1))
  }

  function handleToday() {
    handleSelectDay(todayKey)
  }

  return {
    agendaPastRows: buildRows(past, data, ownPubkey, timezone, true),
    agendaUpcomingRows: buildRows(upcoming, data, ownPubkey, timezone, true),
    calendarFilter: activeFilter,
    dayRows,
    dayTitle: formatDayTitle(selectedKey),
    eventCounts,
    gridDays: buildMonthGrid(month),
    handleNextMonth,
    handlePreviousMonth,
    handleSelectDay,
    handleToday,
    mode,
    monthTitle: formatMonthTitle(month),
    selectedKey,
    setCalendarFilter,
    setMode,
    showToday,
    timezone,
    todayKey
  }
}

export type { CalendarRowItem, NostrCalendarViewMode }
export { useNostrCalendarView }
