import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useFocusEffect } from 'expo-router'
import { useIsFocused } from 'expo-router/react-navigation'
import { useCallback, useState, useSyncExternalStore } from 'react'

import { NostrAPI } from '@/api/nostr'
import {
  NOSTR_CHAT_DEFAULT_SESSION_ID,
  NOSTR_CHAT_PROFILE_RETRY_DELAY_MS,
  NOSTR_CHAT_THREAD_PAGE_SIZE,
  NOSTR_PROFILE_CACHE_TTL_SECS
} from '@/constants/nostr'
import { MS_PER_SECOND } from '@/constants/time'
import { nostrKeys } from '@/db/keys'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import { queryClient } from '@/lib/queryClient'
import { identityChatKey, useNostrChatReplyStore } from '@/store/nostrChatReply'
import type {
  NostrChatConversationItem,
  NostrChatProtocol,
  NostrChatThreadItem
} from '@/types/models/Nostr'
import { announceSentWithoutPow } from '@/utils/chatPowToast'
import {
  acquireChatPipeline,
  getChatPipelineApi,
  getChatPipelineStatus,
  invalidateChatQueries,
  listChatConversationItems,
  loadChatMessageDetail,
  loadChatPeerProfiles,
  loadChatThreadItems,
  loadOlderChatHistory,
  nostrChatQueryKeys,
  resendChatMessage,
  restartChatPipeline,
  sendNip04Chat,
  sendNip17Chat,
  subscribeChatPipelineStatus
} from '@/utils/nostrChat'
import type { ChatSendResult, Nip17SendOptions } from '@/utils/nostrChat'
import { getNostrContactsRelays } from '@/utils/nostrContacts'
import { isNonEmptyString } from '@/utils/string'

type ChatIdentity = {
  npub: string
  nsec?: string
  relays?: string[]
}

const NO_CONVERSATIONS: NostrChatConversationItem[] = []
const NO_THREAD_ITEMS: NostrChatThreadItem[] = []

/**
 * While a chat screen is focused, the shared chat pipeline (NIP-04 + NIP-17
 * subscriptions) is held for the identity. Returns the pipeline status so
 * screens can show relay failures, and a retry that reopens the pipeline.
 */
export function useNostrChatSubscription(identity: ChatIdentity | undefined) {
  const npub = identity?.npub
  const nsec = identity?.nsec
  const relays = identity?.relays

  const isNostrAllowed = useServiceAccess('nostr')

  useFocusEffect(
    useCallback(() => {
      if (
        !isNostrAllowed ||
        !isNonEmptyString(npub) ||
        !isNonEmptyString(nsec)
      ) {
        return
      }
      return acquireChatPipeline({ npub, nsec, relays }).release
    }, [isNostrAllowed, npub, nsec, relays])
  )

  const status = useSyncExternalStore(subscribeChatPipelineStatus, () =>
    getChatPipelineStatus(npub ?? '')
  )
  const [retrying, setRetrying] = useState(false)

  async function retry() {
    if (!isNonEmptyString(npub)) {
      return
    }
    setRetrying(true)
    try {
      await restartChatPipeline(npub)
    } catch {
      // Relay outages are non-fatal; retry state still clears below.
    }
    // The outage that stopped the messages usually hit the follow list too.
    void queryClient.invalidateQueries({
      queryKey: nostrKeys.identityFollowsAll(npub)
    })
    setRetrying(false)
  }

  return { retry, retrying, status }
}

/**
 * Loads kind 0 profiles for DM peers into the shared nostr store so
 * conversations render names instead of raw npubs.
 */
export function useNostrChatProfiles(
  identityRelays: string[] | undefined,
  peerNpubs: string[]
) {
  const isNostrAllowed = useServiceAccess('nostr')
  const peersKey = peerNpubs.toSorted().join(',')
  useQuery({
    enabled: isNostrAllowed && peerNpubs.length > 0,
    queryFn: async () => {
      const loaded = await loadChatPeerProfiles(identityRelays, peerNpubs)
      return loaded
    },
    queryKey: nostrChatQueryKeys.profiles(
      peersKey,
      identityRelays?.join(',') ?? ''
    ),
    retry: 1,
    retryDelay: NOSTR_CHAT_PROFILE_RETRY_DELAY_MS,
    staleTime: NOSTR_PROFILE_CACHE_TTL_SECS * MS_PER_SECOND
  })
}

export function useNostrChatConversations(
  identityNpub: string | undefined,
  protocol: NostrChatProtocol
) {
  const { data } = useQuery({
    enabled: Boolean(identityNpub),
    queryFn: () => listChatConversationItems(identityNpub ?? '', protocol),
    queryKey: nostrChatQueryKeys.conversations(identityNpub ?? '', protocol)
  })
  return data ?? NO_CONVERSATIONS
}

async function sendChatMessage(
  api: NostrAPI,
  identity: { npub: string; nsec: string },
  protocol: NostrChatProtocol,
  peerNpub: string,
  text: string,
  options: Nip17SendOptions
): Promise<ChatSendResult> {
  if (protocol === 'nip17') {
    return await sendNip17Chat(api, identity, peerNpub, text, options)
  }
  return await sendNip04Chat(api, identity, peerNpub, text)
}

async function resendOnChatApi(
  identity: { npub: string; nsec: string; relays?: string[] },
  messageId: string
): Promise<ChatSendResult | null> {
  const pipelineApi = getChatPipelineApi(identity.npub)
  const api =
    pipelineApi ?? new NostrAPI(getNostrContactsRelays(identity.relays))
  try {
    return await resendChatMessage(api, identity, messageId)
  } finally {
    if (!pipelineApi) {
      api.closeAllSubscriptions()
    }
  }
}

export function useNostrChatThread(
  identity: ChatIdentity | undefined,
  protocol: NostrChatProtocol,
  peerNpub: string | undefined,
  peerPubkey: string | undefined,
  sessionId: string = NOSTR_CHAT_DEFAULT_SESSION_ID
) {
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [limit, setLimit] = useState(NOSTR_CHAT_THREAD_PAGE_SIZE)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [historyExhausted, setHistoryExhausted] = useState(false)
  const identityNpub = identity?.npub ?? ''
  const focused = useIsFocused()
  const thread = {
    identityNpub,
    peerPubkey: peerPubkey ?? '',
    protocol,
    sessionId
  }
  const chatKey = identityChatKey(thread)
  const replyToId = useNostrChatReplyStore(
    (state) => state.replyToByChat[chatKey]
  )
  const setReplyStore = useNostrChatReplyStore((state) => state.setReplyTo)
  const clearReplyStore = useNostrChatReplyStore((state) => state.clearReplyTo)

  function setReplyTo(messageId: string) {
    setReplyStore(chatKey, messageId)
  }

  function clearReplyTo() {
    clearReplyStore(chatKey)
  }

  const { data } = useQuery({
    enabled: focused && Boolean(identity && peerPubkey),
    placeholderData: keepPreviousData,
    queryFn: () => loadChatThreadItems(thread, limit),
    queryKey: nostrChatQueryKeys.thread(thread, limit)
  })
  const items = data ?? NO_THREAD_ITEMS

  // The parent can sit past the loaded page (a reply started from the
  // message details), so it falls back to the stored message.
  const loadedReplyParent = replyToId
    ? items.find((item) => item.dm.id === replyToId)
    : undefined
  const { data: storedReplyParent } = useQuery({
    enabled: Boolean(replyToId) && !loadedReplyParent,
    queryFn: () => loadChatMessageDetail(identityNpub, replyToId ?? ''),
    queryKey: nostrChatQueryKeys.message(identityNpub, replyToId ?? '')
  })
  const replyParent = loadedReplyParent?.dm ?? storedReplyParent?.item.dm

  /** Older stored messages first; relays are paged only past local history. */
  async function loadOlder() {
    if (!identity || loadingOlder || historyExhausted) {
      return
    }
    if (items.length >= limit) {
      setLimit(limit + NOSTR_CHAT_THREAD_PAGE_SIZE)
      return
    }
    setLoadingOlder(true)
    try {
      const { exhausted } = await loadOlderChatHistory(identity.npub, protocol)
      setHistoryExhausted(exhausted)
    } catch (error) {
      setLoadingOlder(false)
      throw error
    }
    setLoadingOlder(false)
  }

  async function send(text: string) {
    if (!isNonEmptyString(identity?.nsec) || !isNonEmptyString(peerNpub)) {
      return
    }
    // Clear right away so a slow send can't be re-submitted by accident;
    // the draft is restored if the send fails.
    setInput('')
    setSending(true)
    // Taken from the store, not the parent query, which may still be loading.
    const replyParentId = replyToId
    clearReplyTo()
    // Prefer the warm pipeline (live relay connections) over a fresh API.
    const pipelineApi = getChatPipelineApi(identity.npub)
    const api =
      pipelineApi ?? new NostrAPI(getNostrContactsRelays(identity.relays))
    try {
      const result = await sendChatMessage(
        api,
        { npub: identity.npub, nsec: identity.nsec },
        protocol,
        peerNpub,
        text,
        { replyToId: replyParentId, sessionId }
      )
      announceSentWithoutPow(result)
    } catch (error) {
      setInput(text)
      if (replyParentId) {
        setReplyTo(replyParentId)
      }
      invalidateChatQueries(identity.npub)
      setSending(false)
      if (!pipelineApi) {
        api.closeAllSubscriptions()
      }
      throw error
    }
    invalidateChatQueries(identity.npub)
    setSending(false)
    if (!pipelineApi) {
      api.closeAllSubscriptions()
    }
  }

  async function resend(messageId: string) {
    if (!isNonEmptyString(identity?.nsec)) {
      return
    }
    // The failed send put its text back in the composer; sending that draft
    // as well would deliver the message twice.
    const failed = items.find((item) => item.dm.id === messageId)
    if (failed?.dm.description === input) {
      setInput('')
      clearReplyTo()
    }
    const result = await resendOnChatApi(
      { npub: identity.npub, nsec: identity.nsec, relays: identity.relays },
      messageId
    )
    if (result) {
      announceSentWithoutPow(result)
    }
  }

  return {
    clearReplyTo,
    input,
    items,
    loadOlder,
    loadingOlder,
    replyParent,
    resend,
    send,
    sending,
    setInput,
    setReplyTo
  }
}
