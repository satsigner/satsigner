import { isRecord } from '@/utils/object'

/** A relay message that expects an answer, keyed so the answer finds it. */
export type NostrRequest = {
  key: string
  kind: 'request'
  type: 'AUTH' | 'COUNT' | 'EVENT' | 'REQ'
}

export type NostrCancel = { key: string; kind: 'cancel' }

export type NostrAnswer = {
  accepted: boolean
  key: string
  reason?: string
}

// Relays stream events at high rates; only answers are worth parsing.
const ANSWER_PREFIX = /^\s*\[\s*"(?:CLOSED|COUNT|EOSE|OK)"/

function parseMessage(data: unknown): unknown[] {
  if (typeof data !== 'string') {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(data)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function subscriptionKey(id: string) {
  return `subscription:${id}`
}

function eventKey(id: string) {
  return `event:${id}`
}

export function parseNostrRequest(
  data: unknown
): NostrCancel | NostrRequest | null {
  const [type, body] = parseMessage(data)
  if ((type === 'REQ' || type === 'COUNT') && typeof body === 'string') {
    return { key: subscriptionKey(body), kind: 'request', type }
  }
  if (type === 'CLOSE' && typeof body === 'string') {
    return { key: subscriptionKey(body), kind: 'cancel' }
  }
  if (
    (type === 'EVENT' || type === 'AUTH') &&
    isRecord(body) &&
    typeof body.id === 'string'
  ) {
    return { key: eventKey(body.id), kind: 'request', type }
  }
  return null
}

export function parseNostrAnswer(data: unknown): NostrAnswer | null {
  if (typeof data !== 'string' || !ANSWER_PREFIX.test(data)) {
    return null
  }
  const [type, id, detail, message] = parseMessage(data)
  if (typeof id !== 'string') {
    return null
  }
  if (type === 'OK') {
    return {
      accepted: detail === true,
      key: eventKey(id),
      reason: typeof message === 'string' ? message : undefined
    }
  }
  return {
    accepted: type !== 'CLOSED',
    key: subscriptionKey(id),
    reason: typeof detail === 'string' ? detail : undefined
  }
}
