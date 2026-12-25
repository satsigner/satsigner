import {
  NETWORK_EVENTS,
  NETWORK_LOG_INTERRUPTED_ERROR,
  NETWORK_PROTOCOLS
} from '@/constants/networkLog'
import {
  clearNetworkLogStorage,
  persistNetworkLogEntry,
  readNetworkLogEntries,
  removeNetworkLogEntry
} from '@/storage/networkLog'
import { useNetworkLogStore } from '@/store/networkLog'
import type {
  NetworkEvent,
  NetworkLogEntry,
  NetworkRequest,
  NetworkResult,
  NetworkTag
} from '@/types/models/NetworkLog'
import {
  sanitizeNetworkError,
  sanitizeNetworkUrl
} from '@/utils/networkLogSanitize'
import { isRecord } from '@/utils/object'

/** `null`: the request turned out not to leave the device. */
export type FinishNetworkEntry = (result: NetworkResult | null) => void

const URL_SCHEME = /^([a-z][a-z0-9+.-]*):/i

const recorder: { nextId: number; tag: NetworkTag | null } = {
  nextId: 0,
  tag: null
}

function ignoreResult() {
  // Nothing was logged at the start, so there is nothing to finish.
}

function getProtocol(url: string): NetworkLogEntry['protocol'] | undefined {
  const scheme = URL_SCHEME.exec(url)?.[1].toLowerCase()
  return NETWORK_PROTOCOLS.find((protocol) => protocol === scheme)
}

function getNextId(entries: NetworkLogEntry[]): number {
  return Math.max(-1, ...entries.map(({ id }) => id)) + 1
}

export function networkErrorMessage(error: unknown): string {
  // Electrum servers answer with a plain `{ code, message }` object.
  if (isRecord(error) && typeof error.message === 'string') {
    return error.message
  }
  return error instanceof Error ? error.message : String(error)
}

/**
 * Logs a request as pending and returns the function that settles it. A
 * result that arrives after the log was cleared is dropped. URLs that never
 * leave the device (file, data, blob) are not logged.
 */
export function startNetworkEntry({
  context,
  event,
  method,
  operation,
  source = 'js',
  url
}: NetworkRequest): FinishNetworkEntry {
  const protocol = getProtocol(url)
  if (!protocol || !useNetworkLogStore.getState().enabled) {
    return ignoreResult
  }
  const started: NetworkLogEntry = {
    context: context ?? NETWORK_EVENTS[event],
    event,
    id: recorder.nextId,
    method: method?.toUpperCase(),
    operation,
    protocol,
    source,
    status: 'pending',
    time: Date.now(),
    url: sanitizeNetworkUrl(url, event)
  }
  recorder.nextId += 1
  useNetworkLogStore.getState().addEntry(started)
  persistNetworkLogEntry(started)

  return (result) => {
    const { entries, setEntries, updateEntry } = useNetworkLogStore.getState()

    // Settled, evicted and cleared entries are gone; ids can be reused.
    if (!entries.includes(started)) {
      return
    }
    if (!result) {
      const remaining = entries.filter((entry) => entry !== started)

      // Every id claims a slot on disk, so cached images give theirs back.
      recorder.nextId = getNextId(remaining)
      setEntries(remaining)
      removeNetworkLogEntry(started.id)
      return
    }
    const { error, ok, statusCode } = result
    const finished: NetworkLogEntry = {
      ...started,
      durationMs: Date.now() - started.time,
      error:
        error === undefined ? undefined : sanitizeNetworkError(error, event),
      status: ok ? 'success' : 'failed',
      statusCode
    }
    updateEntry(finished)
    persistNetworkLogEntry(finished)
  }
}

/** Runs `operation` and settles its entry with the outcome. */
export async function settleNetworkEntry<T>(
  finish: FinishNetworkEntry,
  operation: () => Promise<T> | T,
  getResult?: (value: T) => NetworkResult
): Promise<T> {
  try {
    const value = await operation()
    finish(getResult ? getResult(value) : { ok: true })
    return value
  } catch (error) {
    finish({ error: networkErrorMessage(error), ok: false })
    throw error
  }
}

/** Logs work that bypasses fetch and WebSocket: raw sockets, native code. */
export function recordNetworkOperation<T>(
  request: NetworkRequest,
  operation: () => Promise<T> | T,
  getResult?: (value: T) => NetworkResult
): Promise<T> {
  return settleNetworkEntry(startNetworkEntry(request), operation, getResult)
}

/**
 * Names the event behind the requests `request` starts. Only the synchronous
 * part of `request` is covered, so wrap the `fetch` call itself, never an
 * async function that awaits something first.
 */
export function withNetworkEvent<T>(tag: NetworkTag, request: () => T): T {
  const previous = recorder.tag
  recorder.tag = tag
  try {
    return request()
  } finally {
    recorder.tag = previous
  }
}

/** `fetch` whose log entry is named after `event`. */
export function fetchForEvent(
  event: NetworkEvent,
  ...args: Parameters<typeof fetch>
): Promise<Response> {
  return withNetworkEvent({ event }, () => fetch(...args))
}

export function getActiveNetworkTag(): NetworkTag | null {
  return recorder.tag
}

/**
 * Brings back the entries of earlier runs. Requests still pending when the
 * app closed never got a result.
 */
export function loadNetworkLog(): void {
  const entries = readNetworkLogEntries().map(
    (entry): NetworkLogEntry =>
      entry.status === 'pending'
        ? { ...entry, error: NETWORK_LOG_INTERRUPTED_ERROR, status: 'failed' }
        : entry
  )
  recorder.nextId = getNextId(entries)
  useNetworkLogStore.getState().setEntries(entries)
}

/** False when entries may still be on disk. */
export function clearNetworkLog(): boolean {
  useNetworkLogStore.getState().setEntries([])
  return clearNetworkLogStorage()
}
