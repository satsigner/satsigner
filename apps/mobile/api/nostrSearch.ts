import type { NDKEvent } from '@nostr-dev-kit/ndk'
import { nip05 as nostrNip05 } from 'nostr-tools'
import * as nostrKinds from 'nostr-tools/kinds'

import { fetchProfileCoalesced } from '@/api/nostrProfileFetcher'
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

function getSearchRelayUrls(): string[] {
  const seen = new Set<string>()
  const urls: string[] = []
  for (const url of NOSTR_SEARCH_RELAYS) {
    const trimmed = url.trim()
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed)
      urls.push(trimmed)
    }
  }
  return urls
}

async function resolveNip05Candidate(
  query: string,
  identityRelays: readonly string[]
): Promise<SearchCandidate | null> {
  if (!nostrNip05.isNip05(query)) {
    return null
  }
  try {
    const resolved = await nostrNip05.queryProfile(query)
    const pubkey = resolved?.pubkey?.toLowerCase()
    if (!pubkey || !NOSTR_HEX_PUBKEY_RE.test(pubkey)) {
      return null
    }
    const hintRelays = resolved?.relays ?? []
    const lookupRelays = [...new Set([...hintRelays, ...identityRelays])]
    const profile = await fetchProfileCoalesced(pubkey, lookupRelays)
    return {
      profile: profile ?? { nip05: query },
      pubkey
    }
  } catch {
    return null
  }
}

/**
 * Queries NIP-50 search-capable relays for kind-0 profiles matching `query`
 * (plus NIP-05 resolution when `query` looks like a `name@domain` address),
 * keeping the newest event per pubkey and warming the local profile cache.
 *
 * Non-NIP-50 relays (such as a user's regular write/read relays) are excluded
 * from the NIP-50 REQ because relays that do not implement NIP-50 either close
 * the subscription or send an immediate empty EOSE that can short-circuit the
 * search before NIP-50 relays answer.
 */
async function searchNostrProfiles(
  query: string,
  identityRelays: readonly string[] = []
): Promise<SearchCandidate[]> {
  const trimmed = query.trim()
  if (!trimmed) {
    return []
  }
  const relays = getSearchRelayUrls()
  if (relays.length === 0) {
    return []
  }

  const [relayOutcome, nip05Candidate] = await Promise.all([
    collectFromRelays(relays, {
      kinds: [nostrKinds.Metadata],
      limit: NOSTR_SEARCH_RELAY_LIMIT,
      search: trimmed
    }).then(
      (events) => ({ events, ok: true as const }),
      (error: unknown) => ({ error, ok: false as const })
    ),
    resolveNip05Candidate(trimmed, identityRelays)
  ])

  if (!relayOutcome.ok && !nip05Candidate) {
    throw relayOutcome.error
  }

  const newestByPubkey = new Map<
    string,
    { createdAt: number; eventId: string; profile: NostrKind0Profile }
  >()

  if (relayOutcome.ok) {
    for (const event of relayOutcome.events) {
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

  if (nip05Candidate && !newestByPubkey.has(nip05Candidate.pubkey)) {
    candidates.push(nip05Candidate)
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
