import { useMutation, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { toast } from 'sonner-native'

import { NostrAPI } from '@/api/nostr'
import { nostrKeys } from '@/db/keys'
import { useNostrFollowsFetch } from '@/hooks/useNostrFollowsFetch'
import { t } from '@/locales'
import type {
  NostrFetchResult,
  NostrFollowList,
  NostrIdentity
} from '@/types/models/Nostr'
import { getPubKeyHexFromNpub } from '@/utils/nostr'
import { getNostrContactsRelaysKey } from '@/utils/nostrContacts'
import { getNostrErrorMessage } from '@/utils/nostrErrorMessage'
import { applyOptimisticFollowPubkeys } from '@/utils/nostrFollows'
import type { FollowUpdateAction } from '@/utils/nostrFollows'

const FOLLOW_MUTATION_SCOPE = 'nostr-follow-update'

type UseNostrFollowToggleParams = {
  owner: NostrIdentity | undefined
  relays: string[]
  targetPubkeyHex: string | null
}

type FollowMutationContext = {
  previous: NostrFetchResult<NostrFollowList> | undefined
}

async function publishFollowUpdateOnRelays(
  relays: string[],
  ownerNpub: string,
  nsec: string,
  action: FollowUpdateAction,
  fallbackPubkeys: string[]
): Promise<string[]> {
  const api = new NostrAPI(relays)
  try {
    return await api.publishFollowUpdate(
      ownerNpub,
      nsec,
      action,
      fallbackPubkeys
    )
  } finally {
    api.disconnect()
  }
}

export function useNostrFollowToggle({
  owner,
  relays,
  targetPubkeyHex
}: UseNostrFollowToggleParams) {
  const queryClient = useQueryClient()
  const ownerNpub = owner?.npub ?? ''
  const ownerPubkeyHex = ownerNpub
    ? (getPubKeyHexFromNpub(ownerNpub) ?? '')
    : ''
  const normalizedTarget = targetPubkeyHex?.toLowerCase() ?? ''
  const isSelf =
    Boolean(ownerPubkeyHex) &&
    Boolean(normalizedTarget) &&
    ownerPubkeyHex.toLowerCase() === normalizedTarget

  const relaysKey = getNostrContactsRelaysKey(relays)
  const followsQueryKey = nostrKeys.identityFollows(ownerNpub, relaysKey)

  const followsQuery = useNostrFollowsFetch({
    enabled: Boolean(
      owner?.relayConnected === true &&
      ownerNpub &&
      relays.length > 0 &&
      !isSelf
    ),
    npub: ownerNpub,
    relays
  })

  const followedPubkeys = followsQuery.data?.data.pubkeys ?? []
  const isFollowing = Boolean(
    normalizedTarget &&
    followedPubkeys.some((pk) => pk.toLowerCase() === normalizedTarget)
  )

  const canFollow = Boolean(
    owner?.nsec &&
    !owner.isWatchOnly &&
    normalizedTarget &&
    !isSelf &&
    relays.length > 0 &&
    followsQuery.data
  )

  const mutation = useMutation({
    mutationFn: async (action: FollowUpdateAction) => {
      if (!owner?.nsec || !ownerNpub) {
        throw new Error(t('nostrIdentity.error.missingKeys'))
      }
      // Read when it runs: an update queued ahead may have changed the list.
      const current =
        queryClient.getQueryData<NostrFetchResult<NostrFollowList>>(
          followsQueryKey
        )
      return await publishFollowUpdateOnRelays(
        relays,
        ownerNpub,
        owner.nsec,
        action,
        current?.data.pubkeys ?? followedPubkeys
      )
    },
    onError: (error, action, context?: FollowMutationContext) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(followsQueryKey, context.previous)
      } else {
        void queryClient.resetQueries({ queryKey: followsQueryKey })
      }
      // `previous` may hold another update's optimistic change that failed too.
      void queryClient.invalidateQueries({
        queryKey: nostrKeys.identityFollowsAll(ownerNpub)
      })
      const errorKey =
        action.type === 'follow'
          ? 'nostrIdentity.contact.followFailed'
          : 'nostrIdentity.contact.unfollowFailed'
      toast.error(`${t(errorKey)}: ${getNostrErrorMessage(error)}`)
    },
    onMutate: async (action): Promise<FollowMutationContext> => {
      await queryClient.cancelQueries({ queryKey: followsQueryKey })
      const previous =
        queryClient.getQueryData<NostrFetchResult<NostrFollowList>>(
          followsQueryKey
        )
      const currentPubkeys = previous?.data.pubkeys ?? followedPubkeys
      const optimisticPubkeys = applyOptimisticFollowPubkeys(
        currentPubkeys,
        action,
        ownerPubkeyHex
      )
      queryClient.setQueryData<NostrFetchResult<NostrFollowList>>(
        followsQueryKey,
        {
          data: {
            connectedRelayCount:
              previous?.data.connectedRelayCount ?? relays.length,
            kind3Found: true,
            pubkeys: optimisticPubkeys,
            relaysQueried: previous?.data.relaysQueried ?? relays
          },
          source: 'relay'
        }
      )
      return { previous }
    },
    onSuccess: (updatedPubkeys, action) => {
      queryClient.setQueryData<NostrFetchResult<NostrFollowList>>(
        followsQueryKey,
        (current) => ({
          data: {
            connectedRelayCount:
              current?.data.connectedRelayCount ?? relays.length,
            kind3Found: true,
            pubkeys: updatedPubkeys,
            relaysQueried: current?.data.relaysQueried ?? relays
          },
          source: 'relay'
        })
      )
      void queryClient.invalidateQueries({
        queryKey: nostrKeys.contacts(ownerNpub, relaysKey)
      })
      void queryClient.invalidateQueries({
        queryKey: nostrKeys.identityFollowsAll(ownerNpub)
      })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      toast.success(
        t(
          action.type === 'follow'
            ? 'nostrIdentity.contact.followSuccess'
            : 'nostrIdentity.contact.unfollowSuccess'
        )
      )
    },
    // Each update replaces the whole list, so two at once would drop one.
    scope: { id: `${FOLLOW_MUTATION_SCOPE}:${ownerNpub}` }
  })

  function toggleFollow() {
    if (!canFollow || mutation.isPending || !normalizedTarget) {
      return
    }
    mutation.mutate({
      pubkey: normalizedTarget,
      type: isFollowing ? 'unfollow' : 'follow'
    })
  }

  return {
    canFollow,
    followCount: followedPubkeys.length,
    isFollowing,
    isLoadingFollows: followsQuery.isLoading,
    isPending: mutation.isPending,
    isSelf,
    toggleFollow
  }
}
