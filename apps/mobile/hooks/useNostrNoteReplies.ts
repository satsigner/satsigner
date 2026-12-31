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
import type { NostrFeedNoteLike } from '@/types/models/Nostr'
import { getNostrContactsRelaysKey } from '@/utils/nostrContacts'
import { getNostrErrorMessage } from '@/utils/nostrErrorMessage'
import { buildNip10ReplyTags } from '@/utils/nostrNoteThread'

const NO_REPLIES: NostrFeedNoteLike[] = []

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
    queryFn: async () => {
      const api = new NostrAPI(relays, ownPubkeys)
      try {
        return await api.fetchNoteReplies(eventId)
      } finally {
        api.disconnect()
      }
    },
    queryKey,
    staleTime: NOSTR_FEED_STALE_TIME_MS
  })

  const replies = query.data?.data ?? NO_REPLIES
  const authorPubkeys = enabled ? replies.map((r) => r.pubkey) : []

  useNostrProfilesFetch(authorPubkeys, relays)

  return {
    isLoading: query.isLoading,
    isRefetching: query.isRefetching,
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
      const api = new NostrAPI(relays, ownPubkeys)
      try {
        const signed = await api.publishNote(nsec, trimmed, replyTags)
        cacheEvents([signed], ownPubkeys)
        return signed
      } finally {
        api.disconnect()
      }
    },
    onError: (error) => {
      toast.error(
        `${t('nostrIdentity.note.replyFailed')}: ${getNostrErrorMessage(error)}`
      )
    },
    onSuccess: (signed) => {
      queryClient.setQueryData<{ data: NostrFeedNoteLike[]; source: 'relay' }>(
        queryKey,
        (current) => {
          const existing = current?.data ?? []
          if (existing.some((item) => item.id === signed.id)) {
            return current
          }
          return {
            data: [...existing, signed],
            source: 'relay'
          }
        }
      )
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      toast.success(t('nostrIdentity.note.replyPublished'))
    }
  })
}
