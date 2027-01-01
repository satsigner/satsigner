import { nip19 } from 'nostr-tools'

import { NOSTR_HEX_PUBKEY_RE } from '@/constants/nostr'
import type {
  NostrKind0Profile,
  NostrUserSearchResult,
  NostrWotHop
} from '@/types/models/Nostr'
import { getPubKeyHexFromNpub } from '@/utils/nostr'

const NOSTR_URI_PREFIX = 'nostr:'

type WotGraph = {
  /** Direct (1-hop) follows of the active identity. */
  directFollows: ReadonlySet<string>
  /** Number of 1-hop follows that follow each 2-hop pubkey. */
  mutualFollowCounts: ReadonlyMap<string, number>
}

type SearchCandidate = {
  profile: NostrKind0Profile | null
  pubkey: string
}

/**
 * Extracts a hex pubkey if the user pasted an npub, nprofile, nostr: URI,
 * or 64-char hex pubkey. Returns null for plain name / NIP-05 queries.
 */
function parseDirectPubkeyQuery(rawQuery: string): string | null {
  const trimmed = rawQuery.trim()
  if (!trimmed) {
    return null
  }
  const stripped = trimmed.toLowerCase().startsWith(NOSTR_URI_PREFIX)
    ? trimmed.slice(NOSTR_URI_PREFIX.length)
    : trimmed

  const lower = stripped.toLowerCase()
  if (NOSTR_HEX_PUBKEY_RE.test(lower)) {
    return lower
  }

  const fromNpub = getPubKeyHexFromNpub(stripped)
  if (fromNpub) {
    return fromNpub.toLowerCase()
  }

  if (lower.startsWith('nprofile1')) {
    try {
      const decoded = nip19.decode(stripped)
      if (decoded.type === 'nprofile' && decoded.data.pubkey) {
        return decoded.data.pubkey.toLowerCase()
      }
    } catch {
      return null
    }
  }

  return null
}

/**
 * Builds a 2-hop Web of Trust graph from the user's 1-hop follow list and
 * each followed author's kind-3 follow list (`authorPubkey -> followedPubkeys`).
 */
function buildWotGraph(
  ownPubkeyHex: string | null,
  directFollowPubkeys: readonly string[],
  secondHopByAuthor: ReadonlyMap<string, readonly string[]>
): WotGraph {
  const own = ownPubkeyHex?.toLowerCase() ?? null
  const directFollows = new Set<string>()
  for (const pubkey of directFollowPubkeys) {
    const normalized = pubkey.toLowerCase()
    if (NOSTR_HEX_PUBKEY_RE.test(normalized) && normalized !== own) {
      directFollows.add(normalized)
    }
  }

  const mutualFollowCounts = new Map<string, number>()
  for (const [author, followedList] of secondHopByAuthor) {
    if (!directFollows.has(author.toLowerCase())) {
      continue
    }
    const uniqueForAuthor = new Set<string>()
    for (const target of followedList) {
      const normalized = target.toLowerCase()
      if (
        NOSTR_HEX_PUBKEY_RE.test(normalized) &&
        normalized !== own &&
        !directFollows.has(normalized)
      ) {
        uniqueForAuthor.add(normalized)
      }
    }
    for (const target of uniqueForAuthor) {
      mutualFollowCounts.set(target, (mutualFollowCounts.get(target) ?? 0) + 1)
    }
  }

  return { directFollows, mutualFollowCounts }
}

function getWotPlacement(
  pubkey: string,
  wot: WotGraph
): { mutualFollowCount: number; wotHop: NostrWotHop } {
  const normalized = pubkey.toLowerCase()
  if (wot.directFollows.has(normalized)) {
    return { mutualFollowCount: 0, wotHop: 1 }
  }
  const mutuals = wot.mutualFollowCounts.get(normalized) ?? 0
  if (mutuals > 0) {
    return { mutualFollowCount: mutuals, wotHop: 2 }
  }
  return { mutualFollowCount: 0, wotHop: null }
}

function getTextMatchScore(
  candidate: SearchCandidate,
  normalizedQuery: string,
  directPubkey: string | null
): number {
  if (directPubkey && candidate.pubkey.toLowerCase() === directPubkey) {
    return 4
  }
  if (!normalizedQuery) {
    return 0
  }
  const name = candidate.profile?.displayName?.trim().toLowerCase() ?? ''
  const nip05 = candidate.profile?.nip05?.trim().toLowerCase() ?? ''

  if (name === normalizedQuery || nip05 === normalizedQuery) {
    return 3
  }
  if (name.startsWith(normalizedQuery) || nip05.startsWith(normalizedQuery)) {
    return 2
  }
  if (name.includes(normalizedQuery) || nip05.includes(normalizedQuery)) {
    return 1
  }
  return 0
}

function getWotTierRank(wotHop: NostrWotHop): number {
  if (wotHop === 1) {
    return 2
  }
  if (wotHop === 2) {
    return 1
  }
  return 0
}

function mergeProfile(
  existing: NostrKind0Profile | null,
  incoming: NostrKind0Profile | null
): NostrKind0Profile | null {
  if (!existing) {
    return incoming
  }
  if (!incoming) {
    return existing
  }
  return {
    banner: incoming.banner ?? existing.banner,
    displayName: incoming.displayName ?? existing.displayName,
    lud16: incoming.lud16 ?? existing.lud16,
    nip05: incoming.nip05 ?? existing.nip05,
    picture: incoming.picture ?? existing.picture
  }
}

/**
 * Deduplicates search candidates by pubkey, annotates each with its WoT hop
 * and mutual-follow count, and sorts by:
 *   1. Direct pubkey match (if user pasted an npub/nprofile/hex)
 *   2. Web of Trust tier (1-hop > 2-hop > outside WoT)
 *   3. Exact / prefix / substring name match
 *   4. Mutual follow count (for 2-hop)
 *   5. Has profile metadata > alphabetical displayName
 */
function rankUserSearchResults(
  candidates: readonly SearchCandidate[],
  query: string,
  wot: WotGraph
): NostrUserSearchResult[] {
  const normalizedQuery = query.trim().toLowerCase()
  const directPubkey = parseDirectPubkeyQuery(query)

  const byPubkey = new Map<string, SearchCandidate>()
  for (const candidate of candidates) {
    const pubkey = candidate.pubkey.toLowerCase()
    if (!NOSTR_HEX_PUBKEY_RE.test(pubkey)) {
      continue
    }
    const existing = byPubkey.get(pubkey)
    byPubkey.set(pubkey, {
      profile: mergeProfile(existing?.profile ?? null, candidate.profile),
      pubkey
    })
  }

  const annotated: NostrUserSearchResult[] = []
  for (const candidate of byPubkey.values()) {
    const { mutualFollowCount, wotHop } = getWotPlacement(candidate.pubkey, wot)
    annotated.push({
      mutualFollowCount,
      profile: candidate.profile,
      pubkey: candidate.pubkey,
      wotHop
    })
  }

  annotated.sort((a, b) => {
    const aDirect = directPubkey !== null && a.pubkey === directPubkey ? 1 : 0
    const bDirect = directPubkey !== null && b.pubkey === directPubkey ? 1 : 0
    if (aDirect !== bDirect) {
      return bDirect - aDirect
    }

    const tierDiff = getWotTierRank(b.wotHop) - getWotTierRank(a.wotHop)
    if (tierDiff !== 0) {
      return tierDiff
    }

    const matchDiff =
      getTextMatchScore(b, normalizedQuery, directPubkey) -
      getTextMatchScore(a, normalizedQuery, directPubkey)
    if (matchDiff !== 0) {
      return matchDiff
    }

    if (b.mutualFollowCount !== a.mutualFollowCount) {
      return b.mutualFollowCount - a.mutualFollowCount
    }

    const aName = a.profile?.displayName?.trim().toLowerCase() ?? ''
    const bName = b.profile?.displayName?.trim().toLowerCase() ?? ''
    if (Boolean(aName) !== Boolean(bName)) {
      return aName ? -1 : 1
    }
    return aName.localeCompare(bName)
  })

  return annotated
}

const EMPTY_WOT_GRAPH: WotGraph = {
  directFollows: new Set<string>(),
  mutualFollowCounts: new Map<string, number>()
}

export {
  buildWotGraph,
  EMPTY_WOT_GRAPH,
  getWotPlacement,
  parseDirectPubkeyQuery,
  rankUserSearchResults
}
export type { SearchCandidate, WotGraph }
