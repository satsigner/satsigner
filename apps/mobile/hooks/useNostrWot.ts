import { useQuery } from '@tanstack/react-query'

import { fetchSecondHopFollows } from '@/api/nostrSearch'
import { NOSTR_WOT_STALE_TIME_MS } from '@/constants/nostr'
import { nostrKeys } from '@/db/keys'
import { useNostrFollowsFetch } from '@/hooks/useNostrFollowsFetch'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import { getNostrFollowCache } from '@/storage/mmkv'
import { getPubKeyHexFromNpub } from '@/utils/nostr'
import { getNostrContactsRelaysKey } from '@/utils/nostrContacts'
import { buildWotGraph, EMPTY_WOT_GRAPH } from '@/utils/nostrWot'
import type { WotGraph } from '@/utils/nostrWot'

const EMPTY_SECOND_HOP = new Map<string, string[]>()

type UseNostrWotOptions = {
  enabled: boolean
  npub: string
  relays: string[]
}

/**
 * Builds a 2-hop Web of Trust graph for `npub`:
 *  - 1-hop: the identity's own kind-3 follows (instant via cache + relay refresh)
 *  - 2-hop: kind-3 follows of those follows, fetched in batches and cached
 */
function useNostrWot({ enabled, npub, relays }: UseNostrWotOptions): {
  isLoadingWot: boolean
  wot: WotGraph
} {
  const isNostrAllowed = useServiceAccess('nostr')
  const ownPubkeyHex = npub ? getPubKeyHexFromNpub(npub) : null

  const followsQuery = useNostrFollowsFetch({
    enabled: enabled && Boolean(npub),
    npub,
    relays
  })

  const cachedFollows = npub ? getNostrFollowCache(npub) : null
  const directFollows = followsQuery.data?.data.pubkeys ?? cachedFollows ?? []

  const relaysKey = getNostrContactsRelaysKey(relays)
  const secondHopEnabled =
    isNostrAllowed && enabled && directFollows.length > 0 && relays.length > 0

  const secondHopQuery = useQuery({
    enabled: secondHopEnabled,
    queryFn: () => fetchSecondHopFollows(directFollows, relays),
    queryKey: nostrKeys.identityWot(npub, relaysKey),
    refetchOnWindowFocus: false,
    retry: 0,
    staleTime: NOSTR_WOT_STALE_TIME_MS
  })

  if (directFollows.length === 0) {
    return {
      isLoadingWot: followsQuery.isLoading,
      wot: EMPTY_WOT_GRAPH
    }
  }

  const wot = buildWotGraph(
    ownPubkeyHex,
    directFollows,
    secondHopQuery.data ?? EMPTY_SECOND_HOP
  )

  return {
    isLoadingWot: followsQuery.isLoading || secondHopQuery.isLoading,
    wot
  }
}

export { useNostrWot }
