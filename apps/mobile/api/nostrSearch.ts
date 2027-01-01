import type { NDKEvent } from '@nostr-dev-kit/ndk'
import * as nostrKinds from 'nostr-tools/kinds'

import { collectFromRelays } from '@/api/nostrRelayCollect'
import {
  NOSTR_HEX_PUBKEY_RE,
  NOSTR_SEARCH_RELAY_LIMIT,
  NOSTR_SEARCH_RELAYS,
  NOSTR_WOT_SECOND_HOP_AUTHOR_LIMIT,
  NOSTR_WOT_SECOND_HOP_BATCH_SIZE
} from '@/constants/nostr'
import { cacheProfile } from '@/db/nostrCache'
import type { NostrKind0Profile } from '@/types/models/Nostr'
import { chunk } from '@/utils/array'
import { getProfileFromKind0Content } from '@/utils/nostr'
import type { SearchCandidate } from '@/utils/nostrWot'

function getSearchRelayUrls(identityRelays: readonly string[]): string[] {
  const seen = new Set<string>()
  const merged: string[] = []
  for (const url of [...NOSTR_SEARCH_RELAYS, ...identityRelays]) {
    const trimmed = url.trim()
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed)
      merged.push(trimmed)
    }
  }
  return merged
}

/**
 * Queries NIP-50 search-capable relays (plus the user's configured relays)
 * for kind-0 profiles matching `query`, keeping the newest event per pubkey
 * and warming the local profile cache.
 */
async function searchNostrProfiles(
  query: string,
  identityRelays: readonly string[]
): Promise<SearchCandidate[]> {
  const trimmed = query.trim()
  if (!trimmed) {
    return []
  }
  const relays = getSearchRelayUrls(identityRelays)
  if (relays.length === 0) {
    return []
  }

  const events = await collectFromRelays(relays, {
    kinds: [nostrKinds.Metadata],
    limit: NOSTR_SEARCH_RELAY_LIMIT,
    search: trimmed
  })

  const newestByPubkey = new Map<
    string,
    { createdAt: number; eventId: string; profile: NostrKind0Profile }
  >()

  for (const event of events) {
    const pubkey = event.pubkey?.toLowerCase()
    if (!pubkey || !NOSTR_HEX_PUBKEY_RE.test(pubkey)) {
      continue
    }
    const createdAt = event.created_at ?? 0
    const existing = newestByPubkey.get(pubkey)
    if (existing && existing.createdAt > createdAt) {
      continue
    }
    const profile = getProfileFromKind0Content(event.content)
    if (!profile) {
      continue
    }
    newestByPubkey.set(pubkey, {
      createdAt,
      eventId: event.id ?? '',
      profile
    })
  }

  const candidates: SearchCandidate[] = []
  for (const [pubkey, entry] of newestByPubkey) {
    cacheProfile(
      pubkey,
      entry.profile,
      entry.eventId || undefined,
      entry.createdAt
    )
    candidates.push({ profile: entry.profile, pubkey })
  }
  return candidates
}

function extractPTagPubkeys(event: NDKEvent): string[] {
  const followed: string[] = []
  for (const tag of event.tags) {
    if (tag[0] !== 'p' || typeof tag[1] !== 'string') {
      continue
    }
    const pubkey = tag[1].toLowerCase()
    if (NOSTR_HEX_PUBKEY_RE.test(pubkey)) {
      followed.push(pubkey)
    }
  }
  return followed
}

/**
 * Fetches kind-3 follow lists for a bounded sample of the user's 1-hop follows
 * to build the 2-hop Web of Trust graph. Failures on individual chunks are
 * swallowed so partial WoT data is still usable.
 */
async function fetchSecondHopFollows(
  directFollowPubkeys: readonly string[],
  relays: readonly string[]
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>()
  if (directFollowPubkeys.length === 0 || relays.length === 0) {
    return result
  }

  const authors = directFollowPubkeys
    .map((pk) => pk.toLowerCase())
    .filter((pk) => NOSTR_HEX_PUBKEY_RE.test(pk))
    .slice(0, NOSTR_WOT_SECOND_HOP_AUTHOR_LIMIT)

  const batches = chunk(authors, NOSTR_WOT_SECOND_HOP_BATCH_SIZE)
  const newestByAuthor = new Map<
    string,
    { createdAt: number; event: NDKEvent }
  >()

  const settled = await Promise.allSettled(
    batches.map((batch) =>
      collectFromRelays([...relays], {
        authors: batch,
        kinds: [nostrKinds.Contacts]
      })
    )
  )

  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled') {
      continue
    }
    for (const event of outcome.value) {
      const author = event.pubkey?.toLowerCase()
      if (!author || !NOSTR_HEX_PUBKEY_RE.test(author)) {
        continue
      }
      const createdAt = event.created_at ?? 0
      const existing = newestByAuthor.get(author)
      if (!existing || createdAt >= existing.createdAt) {
        newestByAuthor.set(author, { createdAt, event })
      }
    }
  }

  for (const [author, { event }] of newestByAuthor) {
    result.set(author, extractPTagPubkeys(event))
  }

  return result
}

export { fetchSecondHopFollows, getSearchRelayUrls, searchNostrProfiles }
