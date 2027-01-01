import { useNostrFollowsFetch } from '@/hooks/useNostrFollowsFetch'
import { getNostrFollowCache } from '@/storage/mmkv'
import { useNostrChatSettingsStore } from '@/store/nostrChatSettings'
import type {
  NostrChatFilter,
  NostrChatSenderTrust
} from '@/store/nostrChatSettings'
import type { NostrChatConversationItem } from '@/types/models/Nostr'
import { getPubKeyHexFromNpub } from '@/utils/nostr'
import {
  getFollowedPubkeySet,
  selectInboxConversations
} from '@/utils/nostrChatFilter'
import type { SenderTrustMap } from '@/utils/nostrChatFilter'
import { getNostrContactsRelays } from '@/utils/nostrContacts'

const DEFAULT_CHAT_FILTER: NostrChatFilter = 'following'
const EMPTY_TRUST_MAP: SenderTrustMap = {}

type UseNostrChatInboxFilterOptions = {
  conversations: NostrChatConversationItem[]
  identityNpub: string
  identityRelays: string[] | undefined
}

function useNostrChatInboxFilter({
  conversations,
  identityNpub,
  identityRelays
}: UseNostrChatInboxFilterOptions) {
  const filter = useNostrChatSettingsStore(
    (state) => state.chatFilterByNpub[identityNpub] ?? DEFAULT_CHAT_FILTER
  )
  const senderTrustByPeer = useNostrChatSettingsStore(
    (state) => state.senderTrustByNpub[identityNpub] ?? EMPTY_TRUST_MAP
  )
  const setChatFilter = useNostrChatSettingsStore(
    (state) => state.setChatFilter
  )
  const setSenderTrust = useNostrChatSettingsStore(
    (state) => state.setSenderTrust
  )
  const clearSenderTrust = useNostrChatSettingsStore(
    (state) => state.clearSenderTrust
  )
  const follows = useNostrFollowsFetch({
    enabled: identityNpub.length > 0,
    npub: identityNpub,
    relays: getNostrContactsRelays(identityRelays)
  })

  const cachedFollows =
    identityNpub.length > 0 ? getNostrFollowCache(identityNpub) : null
  const followedPubkeys = getFollowedPubkeySet(follows.data, cachedFollows)
  const { othersCount, visibleConversations } = selectInboxConversations({
    conversations,
    filter,
    followedPubkeys,
    ownPubkey: getPubKeyHexFromNpub(identityNpub),
    senderTrustByPeer
  })

  function setFilter(next: NostrChatFilter) {
    setChatFilter(identityNpub, next)
  }

  function setPeerTrust(
    peerPubkey: string,
    trust: NostrChatSenderTrust | null
  ) {
    if (trust === null) {
      clearSenderTrust(identityNpub, peerPubkey)
      return
    }
    setSenderTrust(identityNpub, peerPubkey, trust)
  }

  return {
    filter,
    followedPubkeys,
    followsLoaded: followedPubkeys !== null,
    followsUnavailable: followedPubkeys === null && !follows.isLoading,
    othersCount,
    senderTrustByPeer,
    setFilter,
    setPeerTrust,
    showTabs: followedPubkeys !== null || othersCount > 0,
    visibleConversations
  }
}

export { useNostrChatInboxFilter }
