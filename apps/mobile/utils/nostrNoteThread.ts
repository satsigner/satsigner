import { NOSTR_EVENT_ID_RE } from '@/constants/nostr'

function listValidETags(tags: string[][]): string[][] {
  return tags.filter(
    (t) =>
      typeof t[0] === 'string' &&
      t[0].toLowerCase() === 'e' &&
      typeof t[1] === 'string' &&
      NOSTR_EVENT_ID_RE.test(t[1])
  )
}

function eMarkerNorm(t: string[]): string {
  const raw = typeof t[3] === 'string' ? t[3] : ''
  return raw.trim().toLowerCase()
}

/**
 * NIP-10 style `e` tags: treat as a thread reply (vs quotes).
 * `mention` is for quotes or references, not the reply parent.
 * A lone `root` tag is treated as a reply to that note (common client variant).
 */
export function noteLooksLikeReply(tags: string[][]): boolean {
  const eTags = listValidETags(tags)
  if (eTags.length === 0) {
    return false
  }
  const markers = eTags.map((t) => eMarkerNorm(t))
  if (markers.some((m) => m === 'reply')) {
    return true
  }
  if (markers.every((m) => m === 'mention')) {
    return false
  }
  if (eTags.length >= 2) {
    if (markers.some((m) => m === 'mention')) {
      return false
    }
    return true
  }
  const [m0] = markers
  if (m0 === 'mention') {
    return false
  }
  if (m0 === 'root') {
    return true
  }
  return true
}

/**
 * Immediate parent note id for a reply (NIP-10 `e` tag with `reply`, else
 * legacy last `e` when multiple, else single non-root `e`).
 */
export function getReplyParentEventIdHex(tags: string[][]): string | null {
  if (!noteLooksLikeReply(tags)) {
    return null
  }
  const eTags = listValidETags(tags)
  const replyMarked = eTags.find((t) => eMarkerNorm(t) === 'reply')
  if (replyMarked) {
    return replyMarked[1]
  }
  return eTags.at(-1)?.[1] ?? null
}

export function getRelayHintForEventId(
  tags: string[][],
  eventIdHex: string
): string | undefined {
  const row = tags.find(
    (t) =>
      typeof t[0] === 'string' &&
      t[0].toLowerCase() === 'e' &&
      t[1] === eventIdHex
  )
  const url = row?.[2]
  if (typeof url !== 'string') {
    return undefined
  }
  if (url.startsWith('wss://') || url.startsWith('ws://')) {
    return url
  }
  return undefined
}

/**
 * Extracts the NIP-10 root event id of a note, if it is already part of a
 * thread. Returns null when the note itself is a root note.
 */
export function getThreadRootEventIdHex(tags: string[][]): string | null {
  const eTags = listValidETags(tags)
  if (eTags.length === 0) {
    return null
  }
  const rootMarked = eTags.find((t) => eMarkerNorm(t) === 'root')
  if (rootMarked) {
    return rootMarked[1]
  }
  const nonMention = eTags.filter((t) => eMarkerNorm(t) !== 'mention')
  if (nonMention.length === 0) {
    return null
  }
  return nonMention[0][1]
}

/**
 * Builds NIP-10 compliant `e` and `p` tags for a kind 1 reply to `parent`.
 * Preserves the thread `root` marker when replying inside an existing thread,
 * and copies parent `p` tags (deduped) so everyone in the thread is notified.
 */
export function buildNip10ReplyTags(
  parent: {
    id: string
    pubkey: string
    tags: string[][]
  },
  relayHint = ''
): string[][] {
  const tags: string[][] = []
  const existingRootId = getThreadRootEventIdHex(parent.tags)

  if (existingRootId && existingRootId !== parent.id) {
    const existingRootRelay =
      getRelayHintForEventId(parent.tags, existingRootId) ?? relayHint
    tags.push(['e', existingRootId, existingRootRelay, 'root'])
    tags.push(['e', parent.id, relayHint, 'reply'])
  } else {
    tags.push(['e', parent.id, relayHint, 'root'])
  }

  const seenPubkeys = new Set<string>()
  const addPTag = (pubkey: string) => {
    const normalized = pubkey.trim().toLowerCase()
    if (!normalized || seenPubkeys.has(normalized)) {
      return
    }
    seenPubkeys.add(normalized)
    tags.push(['p', normalized])
  }

  addPTag(parent.pubkey)
  for (const tag of parent.tags) {
    if (tag[0] === 'p' && typeof tag[1] === 'string') {
      addPTag(tag[1])
    }
  }

  return tags
}
