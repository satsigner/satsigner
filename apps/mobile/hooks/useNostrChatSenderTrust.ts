import { useNostrFollowsFetch } from '@/hooks/useNostrFollowsFetch'
import { getNostrFollowCache } from '@/storage/mmkv'
import { useNostrChatSettingsStore } from '@/store/nostrChatSettings'
import type { NostrChatSenderTrust } from '@/store/nostrChatSettings'
import { getPubKeyHexFromNpub } from '@/utils/nostr'
import {
  getFollowedPubkeySet,
  getSenderRelationship
} from '@/utils/nostrChatFilter'
import type { SenderTrustMap } from '@/utils/nostrChatFilter'
import { getNostrContactsRelays } from '@/utils/nostrContacts'

const EMPTY_TRUST_MAP: SenderTrustMap = {}

type UseNostrChatSenderTrustOptions = {
  identityNpub: string
  identityRelays: string[] | undefined
  peerPubkey: string | null
}

function useNostrChatSenderTrust({
  identityNpub,
  identityRelays,
  peerPubkey
}: UseNostrChatSenderTrustOptions) {
  const senderTrustByPeer = useNostrChatSettingsStore(
    (state) => state.senderTrustByNpub[identityNpub] ?? EMPTY_TRUST_MAP
  )
  const setSenderTrust = useNostrChatSettingsStore(
    (state) => state.setSenderTrust
  )
  const clearSenderTrust = useNostrChatSettingsStore(
    (state) => state.clearSenderTrust
  )

  const ownPubkey =
    identityNpub.length > 0 ? getPubKeyHexFromNpub(identityNpub) : null
  const isSelf = peerPubkey !== null && peerPubkey === ownPubkey

  const follows = useNostrFollowsFetch({
    enabled: identityNpub.length > 0 && peerPubkey !== null && !isSelf,
    npub: identityNpub,
    relays: getNostrContactsRelays(identityRelays)
  })
  const cachedFollows =
    identityNpub.length > 0 ? getNostrFollowCache(identityNpub) : null
  const followedPubkeys = getFollowedPubkeySet(follows.data, cachedFollows)

  const relationship =
    peerPubkey !== null && !isSelf
      ? getSenderRelationship(peerPubkey, followedPubkeys, senderTrustByPeer)
      : { isFollowed: null, trust: null }

  function setTrust(next: NostrChatSenderTrust | null) {
    if (peerPubkey === null || isSelf || identityNpub.length === 0) {
      return
    }
    if (next === null) {
      clearSenderTrust(identityNpub, peerPubkey)
      return
    }
    setSenderTrust(identityNpub, peerPubkey, next)
  }

  return {
    canSetTrust: peerPubkey !== null && !isSelf,
    isFollowed: relationship.isFollowed,
    isSelf,
    setTrust,
    trust: relationship.trust
  }
}

export { useNostrChatSenderTrust }
