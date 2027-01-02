import { useQuery } from '@tanstack/react-query'

import { fetchProfileCoalesced } from '@/api/nostrProfileFetcher'
import { searchNostrProfiles } from '@/api/nostrSearch'
import {
  NOSTR_SEARCH_DEBOUNCE_MS,
  NOSTR_SEARCH_LOCAL_LIMIT,
  NOSTR_SEARCH_MIN_QUERY_LENGTH,
  NOSTR_SEARCH_STALE_TIME_MS
} from '@/constants/nostr'
import { nostrKeys } from '@/db/keys'
import { getCachedProfile, searchCachedProfiles } from '@/db/nostrCache'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useNostrWot } from '@/hooks/useNostrWot'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import type { NostrUserSearchResult } from '@/types/models/Nostr'
import { getNostrContactsRelaysKey } from '@/utils/nostrContacts'
import { parseDirectPubkeyQuery, rankUserSearchResults } from '@/utils/nostrWot'
import type { SearchCandidate } from '@/utils/nostrWot'

type UseNostrUserSearchOptions = {
  npub: string
  query: string
  relays: string[]
}

type UseNostrUserSearchResult = {
  isSearchingRelays: boolean
  isWotLoading: boolean
  relayError: boolean
  results: NostrUserSearchResult[]
}

function getLocalCandidates(
  query: string,
  directPubkey: string | null
): SearchCandidate[] {
  const candidates: SearchCandidate[] = []

  if (directPubkey) {
    const cached = getCachedProfile(directPubkey)
    candidates.push({
      profile: cached
        ? {
            banner: cached.banner,
            displayName: cached.displayName,
            lud16: cached.lud16,
            nip05: cached.nip05,
            picture: cached.picture
          }
        : null,
      pubkey: directPubkey
    })
  }

  const cachedMatches = searchCachedProfiles(query, NOSTR_SEARCH_LOCAL_LIMIT)
  for (const cached of cachedMatches) {
    candidates.push({
      profile: {
        banner: cached.banner,
        displayName: cached.displayName,
        lud16: cached.lud16,
        nip05: cached.nip05,
        picture: cached.picture
      },
      pubkey: cached.pubkey
    })
  }

  return candidates
}

function useNostrUserSearch({
  npub,
  query,
  relays
}: UseNostrUserSearchOptions): UseNostrUserSearchResult {
  const isNostrAllowed = useServiceAccess('nostr')
  const trimmed = query.trim()
  const debouncedQuery = useDebouncedValue(trimmed, NOSTR_SEARCH_DEBOUNCE_MS)
  const directPubkey = parseDirectPubkeyQuery(trimmed)

  const { isLoadingWot, wot } = useNostrWot({
    enabled: Boolean(npub),
    npub,
    relays
  })

  const relaysKey = getNostrContactsRelaysKey(relays)
  const shouldQueryRelays =
    isNostrAllowed &&
    !directPubkey &&
    debouncedQuery.length >= NOSTR_SEARCH_MIN_QUERY_LENGTH

  const relayQuery = useQuery({
    enabled: shouldQueryRelays,
    queryFn: () => searchNostrProfiles(debouncedQuery, relays),
    queryKey: nostrKeys.identityUserSearch(npub, debouncedQuery, relaysKey),
    refetchOnWindowFocus: false,
    retry: 0,
    staleTime: NOSTR_SEARCH_STALE_TIME_MS
  })

  const directProfileQuery = useQuery({
    enabled: isNostrAllowed && Boolean(directPubkey),
    queryFn: () =>
      directPubkey
        ? fetchProfileCoalesced(directPubkey, relays)
        : Promise.resolve(null),
    queryKey: ['nostr', 'search-direct-profile', directPubkey, relaysKey],
    refetchOnWindowFocus: false,
    retry: 0,
    staleTime: NOSTR_SEARCH_STALE_TIME_MS
  })

  if (!trimmed) {
    return {
      isSearchingRelays: false,
      isWotLoading: isLoadingWot,
      relayError: false,
      results: []
    }
  }

  const localCandidates = getLocalCandidates(trimmed, directPubkey)
  const directProfileCandidates: SearchCandidate[] =
    directPubkey && directProfileQuery.data
      ? [{ profile: directProfileQuery.data, pubkey: directPubkey }]
      : []
  const relayCandidates =
    shouldQueryRelays && relayQuery.data ? relayQuery.data : []

  const results = rankUserSearchResults(
    [...localCandidates, ...directProfileCandidates, ...relayCandidates],
    trimmed,
    wot
  )

  const pendingDebounce =
    !directPubkey &&
    trimmed.length >= NOSTR_SEARCH_MIN_QUERY_LENGTH &&
    debouncedQuery !== trimmed

  return {
    isSearchingRelays:
      pendingDebounce ||
      (shouldQueryRelays && relayQuery.isFetching) ||
      (Boolean(directPubkey) && directProfileQuery.isFetching),
    isWotLoading: isLoadingWot,
    relayError: shouldQueryRelays && relayQuery.isError && results.length === 0,
    results
  }
}

export { useNostrUserSearch }
