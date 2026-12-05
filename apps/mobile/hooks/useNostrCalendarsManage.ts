import * as nostrKinds from 'nostr-tools/kinds'
import { useState } from 'react'

import type {
  NostrCalendar,
  NostrCalendarRequest
} from '@/types/models/NostrCalendar'
import { randomUuid } from '@/utils/crypto'
import {
  getCalendarRequestKey,
  getCalendarRequests,
  getDeviceTimezone
} from '@/utils/nostrCalendar'

import { useNostrCalendarFetch } from './useNostrCalendarFetch'
import { useNostrCalendarPublish } from './useNostrCalendarPublish'

type CalendarEditorState = {
  calendar?: NostrCalendar
  description: string
  dTag: string
  title: string
}

/** Calendars (kind 31924): list, create, rename, delete, accept requests. */
function useNostrCalendarsManage(npub: string) {
  const calendar = useNostrCalendarFetch(npub)
  const { data } = calendar
  const publish = useNostrCalendarPublish({
    nsec: calendar.identity?.nsec,
    ownPubkey: calendar.ownPubkey,
    relays: calendar.relays,
    relaysKey: calendar.relaysKey
  })
  const [timezone] = useState(getDeviceTimezone)
  const [editor, setEditor] = useState<CalendarEditorState>()
  // One calendar write at a time: each one reads memberships when it starts.
  const calendarBusy =
    publish.saveCalendar.isPending ||
    publish.deleteItem.isPending ||
    publish.acceptRequest.isPending

  const requests = getCalendarRequests(data, timezone)

  function handleNewCalendar() {
    setEditor({ dTag: randomUuid(), description: '', title: '' })
  }

  function handleEditCalendar(item: NostrCalendar) {
    setEditor({
      calendar: item,
      dTag: item.dTag,
      description: item.description,
      title: item.title
    })
  }

  function handleChangeEditor(changes: Partial<CalendarEditorState>) {
    setEditor((current) => (current ? { ...current, ...changes } : current))
  }

  function handleCloseEditor() {
    setEditor(undefined)
  }

  /** Closes the editor that submitted, not one opened since. */
  function closeEditorOf(submitted: CalendarEditorState) {
    return () => {
      setEditor((current) =>
        current?.dTag === submitted.dTag ? undefined : current
      )
    }
  }

  function handleSaveEditor() {
    if (!editor || calendarBusy) {
      return
    }
    publish.saveCalendar.mutate(editor, { onSuccess: closeEditorOf(editor) })
  }

  function handleDeleteCalendar() {
    const target = editor?.calendar
    if (!editor || !target || calendarBusy) {
      return
    }
    publish.deleteItem.mutate(
      {
        coordinate: target.coordinate,
        id: target.id,
        kind: nostrKinds.Calendar
      },
      { onSuccess: closeEditorOf(editor) }
    )
  }

  function handleAcceptRequest(request: NostrCalendarRequest) {
    if (calendarBusy) {
      return
    }
    publish.acceptRequest.mutate(request)
  }

  return {
    acceptingKey:
      publish.acceptRequest.isPending && publish.acceptRequest.variables
        ? getCalendarRequestKey(publish.acceptRequest.variables)
        : undefined,
    calendars: data.calendars,
    canWrite: calendar.canWrite,
    deleting: publish.deleteItem.isPending,
    editor,
    handleAcceptRequest,
    handleChangeEditor,
    handleCloseEditor,
    handleDeleteCalendar,
    handleEditCalendar,
    handleNewCalendar,
    handleSaveEditor,
    isLoading: calendar.isLoading,
    loadFailed: calendar.loadFailed,
    refetch: calendar.refetch,
    requests,
    saving: publish.saveCalendar.isPending
  }
}

export type { CalendarEditorState }
export { useNostrCalendarsManage }
