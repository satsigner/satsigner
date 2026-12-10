import * as nostrKinds from 'nostr-tools/kinds'

import {
  NOSTR_CHAT_AGENT_DELIVERY_TAG,
  NOSTR_CHAT_DEFAULT_SESSION_ID,
  NOSTR_CHAT_SESSION_ID_RE,
  NOSTR_CHAT_SESSION_TAG,
  NOSTR_CHAT_SESSION_TITLE_MAX,
  NOSTR_CHAT_SUBJECT_TAG,
  NOSTR_HEX_PUBKEY_RE,
  NOSTR_REPLY_MARKER
} from '@/constants/nostr'
import { toSingleLinePreview } from '@/utils/string'

function isEventTag(tag: unknown): tag is string[] {
  return (
    Array.isArray(tag) &&
    tag[0] === 'e' &&
    typeof tag[1] === 'string' &&
    NOSTR_HEX_PUBKEY_RE.test(tag[1])
  )
}

function getEventTags(tags: unknown): string[][] {
  return Array.isArray(tags) ? tags.filter(isEventTag) : []
}

function getTagValue(tags: unknown, name: string): string | undefined {
  if (!Array.isArray(tags)) {
    return undefined
  }
  const tag = tags.find(
    (candidate): candidate is string[] =>
      Array.isArray(candidate) &&
      candidate[0] === name &&
      typeof candidate[1] === 'string'
  )
  return tag?.[1]
}

function buildReplyTag(parentId: string): string[] {
  return ['e', parentId, '', NOSTR_REPLY_MARKER]
}

/**
 * NIP-17 marks the direct parent with an `e` tag; a `reply` marker wins
 * when several are present.
 */
function getReplyToId(tags: unknown): string | undefined {
  const eventTags = getEventTags(tags)
  const marked = eventTags.find((tag) => tag[3] === NOSTR_REPLY_MARKER)
  return (marked ?? eventTags[0])?.[1]
}

function buildMessageDeletionTags(messageIds: string[]): string[][] {
  return [
    ...messageIds.map((id) => ['e', id]),
    ['k', String(nostrKinds.PrivateDirectMessage)]
  ]
}

/**
 * Kind 5 tags for deleting a session: every sent message id plus the session
 * tag so the peer (e.g. an agent) and our other devices can drop the session
 * even when we have not sent any messages in it yet.
 */
function buildSessionDeletionTags(
  sessionId: string,
  messageIds: string[]
): string[][] {
  return [
    ...(messageIds.length > 0 ? buildMessageDeletionTags(messageIds) : []),
    ...(isChatSessionId(sessionId) ? [buildSessionTag(sessionId)] : [])
  ]
}

function getDeletionTargetIds(tags: unknown): string[] {
  return getEventTags(tags).map((tag) => tag[1])
}

function isChatSessionId(value: string): boolean {
  return NOSTR_CHAT_SESSION_ID_RE.test(value)
}

function buildSessionTag(sessionId: string): string[] {
  return [NOSTR_CHAT_SESSION_TAG, sessionId]
}

/**
 * The session a message names: null when it has no session tag, the default
 * session ('') when the tag is malformed (a peer picks the id), else the id.
 * Only a message without a tag may inherit its reply parent's session.
 */
function hasTag(tags: unknown, name: string): boolean {
  return (
    Array.isArray(tags) &&
    tags.some((tag) => Array.isArray(tag) && tag[0] === name)
  )
}

function getSessionId(tags: unknown): string | null {
  if (!hasTag(tags, NOSTR_CHAT_SESSION_TAG)) {
    return null
  }
  const value = getTagValue(tags, NOSTR_CHAT_SESSION_TAG)
  return value !== undefined && isChatSessionId(value)
    ? value
    : NOSTR_CHAT_DEFAULT_SESSION_ID
}

function normalizeSessionTitle(title: string): string | undefined {
  const line = toSingleLinePreview(title, NOSTR_CHAT_SESSION_TITLE_MAX)
  return line.length > 0 ? line : undefined
}

function buildSubjectTag(subject: string): string[] {
  return [NOSTR_CHAT_SUBJECT_TAG, subject]
}

function getSubject(tags: unknown): string | undefined {
  const value = getTagValue(tags, NOSTR_CHAT_SUBJECT_TAG)
  return value === undefined ? undefined : normalizeSessionTitle(value)
}

type NostrChatAgentDeliveryMode = 'queue' | 'steer'

function buildAgentDeliveryTag(mode: NostrChatAgentDeliveryMode): string[] {
  return [NOSTR_CHAT_AGENT_DELIVERY_TAG, mode]
}

export {
  buildAgentDeliveryTag,
  buildMessageDeletionTags,
  buildReplyTag,
  buildSessionDeletionTags,
  buildSessionTag,
  buildSubjectTag,
  getDeletionTargetIds,
  getReplyToId,
  getSessionId,
  getSubject,
  isChatSessionId,
  normalizeSessionTitle
}
export type { NostrChatAgentDeliveryMode }
