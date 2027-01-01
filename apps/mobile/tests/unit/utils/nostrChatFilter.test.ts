import type { NostrChatConversationItem } from '@/types/models/Nostr'
import {
  getFollowedPubkeySet,
  getSenderRelationship,
  isInboundMessageAllowed,
  selectInboxConversations,
  splitConversationsByFollows
} from '@/utils/nostrChatFilter'

const STRANGER = {
  hasConversation: false,
  isFollowed: false,
  isOwn: false,
  minPowBits: 16,
  pow: 0
}

describe('isInboundMessageAllowed', () => {
  it('rejects a stranger below the minimum proof of work', () => {
    expect(isInboundMessageAllowed({ ...STRANGER, pow: 15 })).toBe(false)
  })

  it('accepts a stranger at or above the minimum', () => {
    expect(isInboundMessageAllowed({ ...STRANGER, pow: 16 })).toBe(true)
  })

  it('never demands work from followed, known or own senders', () => {
    expect(isInboundMessageAllowed({ ...STRANGER, isFollowed: true })).toBe(
      true
    )
    expect(
      isInboundMessageAllowed({ ...STRANGER, hasConversation: true })
    ).toBe(true)
    expect(isInboundMessageAllowed({ ...STRANGER, isOwn: true })).toBe(true)
  })

  it('accepts a locally trusted stranger without proof of work', () => {
    expect(
      isInboundMessageAllowed({ ...STRANGER, senderTrust: 'trusted' })
    ).toBe(true)
  })

  it('requires proof of work from a locally untrusted followed or known sender', () => {
    expect(
      isInboundMessageAllowed({
        ...STRANGER,
        hasConversation: true,
        isFollowed: true,
        pow: 15,
        senderTrust: 'untrusted'
      })
    ).toBe(false)
    expect(
      isInboundMessageAllowed({
        ...STRANGER,
        isFollowed: true,
        pow: 16,
        senderTrust: 'untrusted'
      })
    ).toBe(true)
  })

  it('accepts everyone when the filter is off', () => {
    expect(isInboundMessageAllowed({ ...STRANGER, minPowBits: 0 })).toBe(true)
    expect(
      isInboundMessageAllowed({
        ...STRANGER,
        minPowBits: 0,
        senderTrust: 'untrusted'
      })
    ).toBe(true)
  })
})

function conversation(
  peerPubkey: string,
  sessionId = ''
): NostrChatConversationItem {
  return {
    lastMessageAt: 0,
    lastMessagePreview: '',
    peerNpub: `npub-${peerPubkey}`,
    peerPubkey,
    sessionId,
    unreadCount: 0
  }
}

describe('splitConversationsByFollows', () => {
  const conversations = ['followed', 'stranger', 'self'].map((peer) =>
    conversation(peer)
  )

  it('splits followed and self peers from non-followed peers', () => {
    const { following, others } = splitConversationsByFollows(
      conversations,
      new Set(['followed']),
      'self'
    )

    expect(following.map((item) => item.peerPubkey)).toStrictEqual([
      'followed',
      'self'
    ])
    expect(others.map((item) => item.peerPubkey)).toStrictEqual(['stranger'])
  })

  it('shows everything when the follow list is unknown', () => {
    expect(
      splitConversationsByFollows(conversations, null, 'self')
    ).toStrictEqual({ following: conversations, others: [] })
  })

  it('treats an empty follow list as following nobody', () => {
    const { others } = splitConversationsByFollows(
      conversations,
      new Set(),
      null
    )

    expect(others).toHaveLength(3)
  })

  it('promotes locally trusted non-follows and demotes locally untrusted follows', () => {
    const { following, others } = splitConversationsByFollows(
      conversations,
      new Set(['followed']),
      'self',
      {
        followed: 'untrusted',
        stranger: 'trusted'
      }
    )

    expect(following.map((item) => item.peerPubkey)).toStrictEqual([
      'stranger',
      'self'
    ])
    expect(others.map((item) => item.peerPubkey)).toStrictEqual(['followed'])
  })

  it('still separates locally untrusted senders when the follow list is unknown', () => {
    const { following, others } = splitConversationsByFollows(
      conversations,
      null,
      'self',
      { stranger: 'untrusted' }
    )

    expect(following.map((item) => item.peerPubkey)).toStrictEqual([
      'followed',
      'self'
    ])
    expect(others.map((item) => item.peerPubkey)).toStrictEqual(['stranger'])
  })
})

describe('getSenderRelationship', () => {
  it('distinguishes follow status and local trust independently', () => {
    expect(
      getSenderRelationship('alice', new Set(['alice']), { alice: 'untrusted' })
    ).toStrictEqual({ isFollowed: true, trust: 'untrusted' })

    expect(
      getSenderRelationship('bob', new Set(['alice']), { bob: 'trusted' })
    ).toStrictEqual({ isFollowed: false, trust: 'trusted' })

    expect(getSenderRelationship('carol', null, {})).toStrictEqual({
      isFollowed: null,
      trust: null
    })
  })
})

function followList(pubkeys: string[]) {
  return {
    connectedRelayCount: 1,
    kind3Found: pubkeys.length > 0,
    pubkeys,
    relaysQueried: []
  }
}

describe('getFollowedPubkeySet', () => {
  it('is unknown before the follow list loads when nothing is cached', () => {
    expect(getFollowedPubkeySet(undefined)).toBeNull()
  })

  it('uses the cached follow list while the relay fetch is still loading', () => {
    expect(getFollowedPubkeySet(undefined, ['a', 'b'])).toStrictEqual(
      new Set(['a', 'b'])
    )
  })

  it('is unknown when the fetch failed with nothing cached', () => {
    expect(
      getFollowedPubkeySet({
        data: followList([]),
        error: 'timeout',
        source: 'cache'
      })
    ).toBeNull()
  })

  it('falls back to cached follows when relays did not connect', () => {
    expect(
      getFollowedPubkeySet(
        {
          data: {
            connectedRelayCount: 0,
            kind3Found: false,
            pubkeys: [],
            relaysQueried: []
          },
          source: 'relay'
        },
        ['a']
      )
    ).toStrictEqual(new Set(['a']))
  })

  it('uses the cached list when the fetch failed', () => {
    expect(
      getFollowedPubkeySet({
        data: followList(['a']),
        error: 'timeout',
        source: 'cache'
      })
    ).toStrictEqual(new Set(['a']))
  })

  it('trusts an empty list the relays answered with', () => {
    expect(
      getFollowedPubkeySet({ data: followList([]), source: 'relay' })
    ).toStrictEqual(new Set())
  })
})

describe('selectInboxConversations', () => {
  const conversations = ['followed', 'stranger-1', 'stranger-2'].map((peer) =>
    conversation(peer)
  )
  const base = {
    conversations,
    followedPubkeys: new Set(['followed']),
    ownPubkey: null
  }

  it('shows people you follow on the following tab', () => {
    const { othersCount, visibleConversations } = selectInboxConversations({
      ...base,
      filter: 'following'
    })

    expect(visibleConversations.map((item) => item.peerPubkey)).toStrictEqual([
      'followed'
    ])
    expect(othersCount).toBe(2)
  })

  it('shows strangers on the others tab', () => {
    const { visibleConversations } = selectInboxConversations({
      ...base,
      filter: 'others'
    })

    expect(visibleConversations.map((item) => item.peerPubkey)).toStrictEqual([
      'stranger-1',
      'stranger-2'
    ])
  })

  it('shows everything on either tab when follows are unknown', () => {
    const { othersCount, visibleConversations } = selectInboxConversations({
      ...base,
      filter: 'others',
      followedPubkeys: null
    })

    expect(visibleConversations).toStrictEqual(conversations)
    expect(othersCount).toBe(0)
  })

  it('shows locally untrusted senders on the others tab even when follows are unknown', () => {
    const { othersCount, visibleConversations } = selectInboxConversations({
      ...base,
      filter: 'others',
      followedPubkeys: null,
      senderTrustByPeer: { 'stranger-1': 'untrusted' }
    })

    expect(visibleConversations.map((item) => item.peerPubkey)).toStrictEqual([
      'stranger-1'
    ])
    expect(othersCount).toBe(1)
  })

  it('counts a stranger with several sessions once, like the list card', () => {
    const { othersCount, visibleConversations } = selectInboxConversations({
      ...base,
      conversations: [
        ...conversations,
        conversation('stranger-1', 'a'.repeat(32)),
        conversation('stranger-1', 'b'.repeat(32))
      ],
      filter: 'others'
    })

    expect(visibleConversations).toHaveLength(4)
    expect(othersCount).toBe(2)
  })
})
