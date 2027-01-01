import { NOSTR_HEX_PUBKEY_RE } from '@/constants/nostr'

export type FollowUpdateAction =
  | { type: 'follow'; pubkey: string; relayUrl?: string; petname?: string }
  | { type: 'unfollow'; pubkey: string }

export type ExistingKind3Event = {
  content: string
  tags: string[][]
}

function normalizePubkey(pubkey: string): string {
  return pubkey.trim().toLowerCase()
}

/**
 * Applies a follow or unfollow operation to an existing NIP-02 kind 3 contact
 * list, preserving every non-`p` tag, every other `p` tag's relay hint and
 * petname, and the existing content (legacy relay JSON used by older clients).
 */
export function applyFollowUpdate(
  existing: ExistingKind3Event | null,
  action: FollowUpdateAction,
  ownPubkeyHex?: string
): ExistingKind3Event {
  const target = normalizePubkey(action.pubkey)
  const own = ownPubkeyHex ? normalizePubkey(ownPubkeyHex) : ''
  const existingTags = existing?.tags ?? []
  const content = existing?.content ?? ''

  if (!NOSTR_HEX_PUBKEY_RE.test(target) || (own && target === own)) {
    return { content, tags: existingTags.map((tag) => [...tag]) }
  }

  if (action.type === 'unfollow') {
    const tags = existingTags
      .filter(
        (tag) => !(tag[0] === 'p' && normalizePubkey(tag[1] ?? '') === target)
      )
      .map((tag) => [...tag])
    return { content, tags }
  }

  const alreadyFollowed = existingTags.some(
    (tag) => tag[0] === 'p' && normalizePubkey(tag[1] ?? '') === target
  )
  const nextTags = existingTags.map((tag) => [...tag])
  if (alreadyFollowed) {
    return { content, tags: nextTags }
  }

  const pTag = ['p', target]
  if (action.relayUrl || action.petname) {
    pTag.push(action.relayUrl ?? '')
  }
  if (action.petname) {
    pTag.push(action.petname)
  }
  nextTags.push(pTag)
  return { content, tags: nextTags }
}

export function applyOptimisticFollowPubkeys(
  pubkeys: string[],
  action: FollowUpdateAction,
  ownPubkeyHex?: string
): string[] {
  const target = normalizePubkey(action.pubkey)
  const own = ownPubkeyHex ? normalizePubkey(ownPubkeyHex) : ''
  if (!NOSTR_HEX_PUBKEY_RE.test(target) || (own && target === own)) {
    return pubkeys
  }
  if (action.type === 'unfollow') {
    return pubkeys.filter((pk) => normalizePubkey(pk) !== target)
  }
  if (pubkeys.some((pk) => normalizePubkey(pk) === target)) {
    return pubkeys
  }
  return [...pubkeys, target]
}
