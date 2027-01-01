import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { toast } from 'sonner-native'

import { NostrAPI } from '@/api/nostr'
import { NOSTR_FEED_STALE_TIME_MS } from '@/constants/nostr'
import { nostrKeys } from '@/db/keys'
import { cacheEvents } from '@/db/nostrCache'
import { useNostrProfilesFetch } from '@/hooks/useNostrProfilesFetch'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import { t } from '@/locales'
import type { NostrFeedNoteLike, NostrFetchResult } from '@/types/models/Nostr'
import { getNostrContactsRelaysKey } from '@/utils/nostrContacts'
import {
  getNostrErrorCode,
  getNostrErrorMessage
} from '@/utils/nostrErrorMessage'
import { buildNip10ReplyTags } from '@/utils/nostrNoteThread'

const NO_REPLIES: NostrFeedNoteLike[] = []
const locallyPublishedReplies = new Map<string, NostrFeedNoteLike[]>()

function recordLocallyPublishedReply(
  eventId: string,
  reply: NostrFeedNoteLike
) {
  const existing = locallyPublishedReplies.get(eventId) ?? []
  if (existing.some((item) => item.id === reply.id)) {
    return
  }
  locallyPublishedReplies.set(eventId, [...existing, reply])
}

function mergeReplies(...lists: NostrFeedNoteLike[][]) {
  const byId = new Map<string, NostrFeedNoteLike>(
    lists.flat().map((reply) => [reply.id, reply])
  )
  return [...byId.values()].toSorted((a, b) => a.created_at - b.created_at)
}

function mergeLocallyPublishedReplies(
  eventId: string,
  remoteReplies: NostrFeedNoteLike[]
): NostrFeedNoteLike[] {
  const local = locallyPublishedReplies.get(eventId)
  if (!local || local.length === 0) {
    return remoteReplies
  }
  const remoteIds = new Set(remoteReplies.map((r) => r.id))
  const remainingLocal = local.filter((r) => !remoteIds.has(r.id))
  if (remainingLocal.length === 0) {
    locallyPublishedReplies.delete(eventId)
    return remoteReplies
  }
  locallyPublishedReplies.set(eventId, remainingLocal)
  return mergeReplies(remoteReplies, remainingLocal)
}

async function fetchRepliesFromRelays(
  relays: string[],
  ownPubkeys: string[],
  eventId: string,
  getKnownReplies: () => NostrFeedNoteLike[]
): Promise<NostrFetchResult<NostrFeedNoteLike[]>> {
  const api = new NostrAPI(relays, ownPubkeys)
  try {
    const result = await api.fetchNoteReplies(eventId)
    if (result.error) {
      // No relay answered, so nothing here confirms a locally published reply.
      return {
        ...result,
        data: mergeReplies(
          result.data,
          getKnownReplies(),
          locallyPublishedReplies.get(eventId) ?? NO_REPLIES
        )
      }
    }
    return {
      ...result,
      data: mergeLocallyPublishedReplies(eventId, result.data)
    }
  } finally {
    api.disconnect()
  }
}

async function publishReplyToRelays(
  relays: string[],
  ownPubkeys: string[],
  nsec: string,
  trimmed: string,
  replyTags: string[][]
): Promise<NostrFeedNoteLike> {
  const api = new NostrAPI(relays, ownPubkeys)
  try {
    const signed = await api.publishNote(nsec, trimmed, replyTags)
    cacheEvents([signed], ownPubkeys)
    return signed
  } finally {
    api.disconnect()
  }
}

type UseNostrNoteRepliesParams = {
  enabled: boolean
  eventId: string
  ownPubkeys: string[]
  relays: string[]
}

export function useNostrNoteReplies({
  enabled,
  eventId,
  ownPubkeys,
  relays
}: UseNostrNoteRepliesParams) {
  const isNostrAllowed = useServiceAccess('nostr')
  const relaysKey = getNostrContactsRelaysKey(relays)
  const queryKey = nostrKeys.identityNoteReplies(eventId, relaysKey)

  const query = useQuery({
    enabled:
      isNostrAllowed && enabled && eventId.length > 0 && relays.length > 0,
    queryFn: ({ client }) =>
      fetchRepliesFromRelays(
        relays,
        ownPubkeys,
        eventId,
        () =>
          client.getQueryData<NostrFetchResult<NostrFeedNoteLike[]>>(queryKey)
            ?.data ?? NO_REPLIES
      ),
    queryKey,
    staleTime: NOSTR_FEED_STALE_TIME_MS
  })

  const replies = query.data?.data ?? NO_REPLIES
  const error =
    query.data?.error ??
    (query.error ? getNostrErrorCode(query.error) : undefined)
  const authorPubkeys = enabled
    ? [...new Set(replies.map((r) => r.pubkey.toLowerCase()))]
    : []

  const profiles = useNostrProfilesFetch(authorPubkeys, relays)

  return {
    error,
    isLoading: query.isLoading,
    isRefetching: query.isRefetching,
    profiles,
    queryKey,
    refetch: query.refetch,
    replies
  }
}

type UseNostrNoteReplyPublishParams = {
  eventId: string
  nsec?: string
  ownPubkeys: string[]
  parentNote: { id: string; pubkey: string; tags: string[][] } | null
  relays: string[]
}

export function useNostrNoteReplyPublish({
  eventId,
  nsec,
  ownPubkeys,
  parentNote,
  relays
}: UseNostrNoteReplyPublishParams) {
  const queryClient = useQueryClient()
  const relaysKey = getNostrContactsRelaysKey(relays)
  const queryKey = nostrKeys.identityNoteReplies(eventId, relaysKey)

  return useMutation({
    mutationFn: async (text: string) => {
      if (!nsec || !parentNote) {
        throw new Error(t('nostrIdentity.error.missingKeys'))
      }
      const trimmed = text.trim()
      if (!trimmed) {
        throw new Error(t('nostrIdentity.note.replyEmpty'))
      }
      const replyTags = buildNip10ReplyTags(parentNote, relays[0] ?? '')
      return await publishReplyToRelays(
        relays,
        ownPubkeys,
        nsec,
        trimmed,
        replyTags
      )
    },
    onError: (error) => {
      toast.error(
        `${t('nostrIdentity.note.replyFailed')}: ${getNostrErrorMessage(error)}`
      )
    },
    onSuccess: (signed) => {
      recordLocallyPublishedReply(eventId, signed)
      queryClient.setQueryData<NostrFetchResult<NostrFeedNoteLike[]>>(
        queryKey,
        (current) => {
          const existing = current?.data ?? []
          if (existing.some((item) => item.id === signed.id)) {
            return current
          }
          return {
            ...current,
            data: [...existing, signed].toSorted(
              (a, b) => a.created_at - b.created_at
            ),
            source: current?.source ?? 'relay'
          }
        }
      )
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      toast.success(t('nostrIdentity.note.replyPublished'))
    }
  })
}
