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
  peersWrittenTo: ReadonlySet<string>,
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
  return followedPubkeys.has(peerPubkey) || peersWrittenTo.has(peerPubkey)
}

/**
 * Splits the inbox into trusted / followed (or written-to, or self) senders
 * and message requests / untrusted senders. Local trust overrides always take
 * precedence over follow status; without a follow list, non-untrusted
 * conversations stay visible so an outage never hides messages.
 */
function splitConversationsByFollows(
  conversations: NostrChatConversationItem[],
  followedPubkeys: ReadonlySet<string> | null,
  ownPubkey: string | null,
  peersWrittenTo: ReadonlySet<string>,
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
        peersWrittenTo,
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
 * A failed fetch with nothing cached yields an empty list that would push
 * every conversation into "others", so it counts as unknown instead.
 */
function getFollowedPubkeySet(
  result: NostrFetchResult<NostrFollowList> | undefined
): ReadonlySet<string> | null {
  if (!result) {
    return null
  }
  if (result.error && result.data.pubkeys.length === 0) {
    return null
  }
  return new Set(result.data.pubkeys)
}

type InboxSelectionInput = {
  conversations: NostrChatConversationItem[]
  filter: NostrChatFilter
  followedPubkeys: ReadonlySet<string> | null
  ownPubkey: string | null
  peersWrittenTo: ReadonlySet<string>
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
  peersWrittenTo,
  senderTrustByPeer = {}
}: InboxSelectionInput): InboxSelection {
  const { following, others } = splitConversationsByFollows(
    conversations,
    followedPubkeys,
    ownPubkey,
    peersWrittenTo,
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
