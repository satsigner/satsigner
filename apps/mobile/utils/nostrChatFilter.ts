import type {
  NostrChatFilter,
  NostrChatSenderTrust
} from '@/store/nostrChatSettings'
import type {
  NostrChatConversationItem,
  NostrFetchResult,
  NostrFollowList
} from '@/types/models/Nostr'

type SenderTrustMap = Readonly<Record<string, NostrChatSenderTrust>>

type SenderRelationship = {
  isFollowed: boolean | null
  trust: NostrChatSenderTrust | null
}

type InboundMessageCheck = {
  /** Peer we already wrote to, so the thread is a conversation, not spam. */
  hasConversation: boolean
  isFollowed: boolean
  isOwn: boolean
  minPowBits: number
  pow: number
  /** Local manual override for this sender, if set. */
  senderTrust?: NostrChatSenderTrust
}

/**
 * Proof of work is only demanded from strangers: our own copies, locally
 * trusted senders, people we follow and peers we already talk to always get
 * through. Marking a sender untrusted requires PoW even if followed or
 * previously contacted.
 */
function isInboundMessageAllowed({
  hasConversation,
  isFollowed,
  isOwn,
  minPowBits,
  pow,
  senderTrust
}: InboundMessageCheck): boolean {
  if (isOwn || senderTrust === 'trusted' || minPowBits <= 0) {
    return true
  }
  if (senderTrust === 'untrusted') {
    return pow >= minPowBits
  }
  return isFollowed || hasConversation || pow >= minPowBits
}

type ConversationBuckets = {
  following: NostrChatConversationItem[]
  others: NostrChatConversationItem[]
}

function getSenderRelationship(
  peerPubkey: string,
  followedPubkeys: ReadonlySet<string> | null,
  senderTrustByPeer: SenderTrustMap = {}
): SenderRelationship {
  return {
    isFollowed:
      followedPubkeys === null ? null : followedPubkeys.has(peerPubkey),
    trust: senderTrustByPeer[peerPubkey] ?? null
  }
}

function isConversationInPrimaryInbox(
  peerPubkey: string,
  followedPubkeys: ReadonlySet<string> | null,
  ownPubkey: string | null,
  senderTrustByPeer: SenderTrustMap
): boolean {
  if (peerPubkey === ownPubkey) {
    return true
  }
  const trust = senderTrustByPeer[peerPubkey]
  if (trust === 'trusted') {
    return true
  }
  if (trust === 'untrusted') {
    return false
  }
  if (followedPubkeys === null) {
    return true
  }
  return followedPubkeys.has(peerPubkey)
}

/**
 * Splits the inbox into trusted / followed (or self) senders and non-followed /
 * untrusted senders. Local trust overrides always take precedence over follow
 * status; without a follow list, non-untrusted conversations stay visible so an
 * outage never hides messages.
 */
function splitConversationsByFollows(
  conversations: NostrChatConversationItem[],
  followedPubkeys: ReadonlySet<string> | null,
  ownPubkey: string | null,
  senderTrustByPeer: SenderTrustMap = {}
): ConversationBuckets {
  const following: NostrChatConversationItem[] = []
  const others: NostrChatConversationItem[] = []
  for (const item of conversations) {
    if (
      isConversationInPrimaryInbox(
        item.peerPubkey,
        followedPubkeys,
        ownPubkey,
        senderTrustByPeer
      )
    ) {
      following.push(item)
    } else {
      others.push(item)
    }
  }
  return { following, others }
}

/**
 * Falls back to the cached follow list while loading or offline. A failed or
 * disconnected fetch with nothing cached counts as unknown instead of an empty
 * follow list so an outage never pushes every conversation into "others".
 */
function getFollowedPubkeySet(
  result: NostrFetchResult<NostrFollowList> | undefined,
  cachedPubkeys: readonly string[] | null = null
): ReadonlySet<string> | null {
  if (!result) {
    return cachedPubkeys !== null ? new Set(cachedPubkeys) : null
  }
  const unavailable =
    result.error !== undefined ||
    (!result.data.kind3Found && result.data.connectedRelayCount === 0)
  if (unavailable && result.data.pubkeys.length === 0) {
    return cachedPubkeys !== null ? new Set(cachedPubkeys) : null
  }
  return new Set(result.data.pubkeys)
}

type InboxSelectionInput = {
  conversations: NostrChatConversationItem[]
  filter: NostrChatFilter
  followedPubkeys: ReadonlySet<string> | null
  ownPubkey: string | null
  senderTrustByPeer?: SenderTrustMap
}

type InboxSelection = {
  othersCount: number
  visibleConversations: NostrChatConversationItem[]
}

function selectInboxConversations({
  conversations,
  filter,
  followedPubkeys,
  ownPubkey,
  senderTrustByPeer = {}
}: InboxSelectionInput): InboxSelection {
  const { following, others } = splitConversationsByFollows(
    conversations,
    followedPubkeys,
    ownPubkey,
    senderTrustByPeer
  )
  // The list shows one card per peer, however many sessions it has.
  const othersCount = new Set(others.map((item) => item.peerPubkey)).size
  const canSplit = followedPubkeys !== null || othersCount > 0
  return {
    othersCount,
    visibleConversations: canSplit && filter === 'others' ? others : following
  }
}

export {
  getFollowedPubkeySet,
  getSenderRelationship,
  isInboundMessageAllowed,
  selectInboxConversations,
  splitConversationsByFollows
}
export type { ConversationBuckets, SenderRelationship, SenderTrustMap }
