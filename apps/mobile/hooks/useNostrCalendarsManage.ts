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
  const editorBusy =
    publish.saveCalendar.isPending || publish.deleteItem.isPending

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

  function handleSaveEditor() {
    if (!editor || editorBusy) {
      return
    }
    publish.saveCalendar.mutate(editor, { onSuccess: handleCloseEditor })
  }

  function handleDeleteCalendar() {
    const target = editor?.calendar
    if (!target || editorBusy) {
      return
    }
    publish.deleteItem.mutate(
      {
        coordinate: target.coordinate,
        id: target.id,
        kind: nostrKinds.Calendar
      },
      { onSuccess: handleCloseEditor }
    )
  }

  function handleAcceptRequest(request: NostrCalendarRequest) {
    if (publish.acceptRequest.isPending) {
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
