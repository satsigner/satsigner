// Real nostr-tools for genuine NIP-04/NIP-17 crypto; NDK stays mocked (the
// manual mock preserves event fields) so no sockets are opened.
jest.mock<typeof import('nostr-tools')>('nostr-tools', () =>
  jest.requireActual('nostr-tools')
)
jest.mock('@nostr-dev-kit/ndk')

function mockStoredSessions(): Map<string, unknown> {
  return jest.requireMock<{ __sessions: Map<string, unknown> }>(
    '@/db/mutations/nostrChat'
  ).__sessions
}

// In-memory chat message store — precise insert/dedup behavior without SQLite.
jest.mock<typeof import('@/db/mutations/nostrChat')>(
  '@/db/mutations/nostrChat',
  () => {
    const store = new Map<string, unknown>()
    const reactions = new Map<string, { author: string; id: string }>()
    const sessions = new Map<string, unknown>()
    const sessionStates = new Map<string, { createdAt: number }>()
    return {
      __reactions: reactions,
      __sessionStates: sessionStates,
      __sessions: sessions,
      __store: store,
      adoptChatSessionSubject: jest.fn(
        (key: { sessionId: string }, title: string) => {
          const session = sessions.get(key.sessionId) as
            | { title?: string; titleLocked?: boolean }
            | undefined
          if (session && !session.title && !session.titleLocked) {
            session.title = title
          }
        }
      ),
      deleteChatMessages: jest.fn((_npub: string, ids: string[]) => {
        for (const id of ids) {
          store.delete(id)
        }
      }),
      deleteChatMessagesForIdentity: jest.fn(),
      deleteChatReactions: jest.fn(
        (_npub: string, author: string, ids: string[]) => {
          for (const id of ids) {
            if (reactions.get(id)?.author === author) {
              reactions.delete(id)
            }
          }
        }
      ),
      deleteChatSession: jest.fn((key: { sessionId: string }) => {
        sessions.delete(key.sessionId)
      }),
      failInterruptedChatSends: jest.fn(),
      insertChatMessage: jest.fn((message: { id: string }) => {
        if (store.has(message.id)) {
          return false
        }
        store.set(message.id, message)
        return true
      }),
      insertChatReaction: jest.fn(
        (reaction: { author: string; id: string }) => {
          if (reactions.has(reaction.id)) {
            return false
          }
          reactions.set(reaction.id, reaction)
          return true
        }
      ),
      insertChatSession: jest.fn((session: { sessionId: string }) => {
        if (sessions.has(session.sessionId)) {
          return false
        }
        sessions.set(session.sessionId, session)
        return true
      }),
      markChatThreadRead: jest.fn(() => 0),
      updateChatMessageStatus: jest.fn(
        (_npub: string, id: string, status: string) => {
          const message = store.get(id) as { status: string } | undefined
          if (message) {
            message.status = status
          }
        }
      ),
      upsertChatSessionState: jest.fn(
        (record: { author: string; createdAt: number; sessionId: string }) => {
          const key = `${record.sessionId}|${record.author}`
          const current = sessionStates.get(key)
          if (current && current.createdAt >= record.createdAt) {
            return false
          }
          sessionStates.set(key, record)
          return true
        }
      )
    }
  }
)

jest.mock<typeof import('@/db/queries/nostrChat')>(
  '@/db/queries/nostrChat',
  () => {
    type MockStoredMessage = {
      created_at: number
      direction: string
      id: string
      peerPubkey: string
      protocol: string
      sessionId: string
      status: string
    }
    function storedMessages(): MockStoredMessage[] {
      const { __store } = jest.requireMock<{
        __store: Map<string, MockStoredMessage>
      }>('@/db/mutations/nostrChat')
      return [...__store.values()]
    }
    return {
      countChatSessions: jest.fn(() => mockStoredSessions().size),
      getChatMessage: jest.fn(
        (_npub: string, id: string) =>
          storedMessages().find((m) => m.id === id) ?? null
      ),
      getChatReplyParent: jest.fn(() => null),
      getChatReplyParentSessionId: jest.fn(
        (_npub: string, peer: string, id: string) =>
          storedMessages().find((m) => m.id === id && m.peerPubkey === peer)
            ?.sessionId ?? null
      ),
      getChatSession: jest.fn(
        (_npub: string, _peer: string, sessionId: string) =>
          mockStoredSessions().get(sessionId) ?? null
      ),
      getNewestSentChatMessageCreatedAt: jest.fn(
        (_npub: string, protocol: string) => {
          const times = storedMessages()
            .filter((m) => m.protocol === protocol && m.status === 'sent')
            .map((m) => m.created_at)
          return times.length > 0 ? Math.max(...times) : null
        }
      ),
      getOldestChatMessageCreatedAt: jest.fn(() => null),
      hasChatMessage: jest.fn((_npub: string, id: string) =>
        storedMessages().some((m) => m.id === id)
      ),
      hasDeliveredChatSessionMessage: jest.fn(
        (_npub: string, _peer: string, sessionId: string) =>
          storedMessages().some(
            (m) =>
              m.sessionId === sessionId &&
              m.direction === 'out' &&
              m.status === 'sent'
          )
      ),
      hasOutgoingChatMessage: jest.fn((_npub: string, peer: string) =>
        storedMessages().some(
          (m) => m.peerPubkey === peer && m.direction === 'out'
        )
      ),
      listChatConversations: jest.fn(() => []),
      listChatReplies: jest.fn(() => []),
      listChatThread: jest.fn((thread: { sessionId: string }, limit: number) =>
        storedMessages()
          .filter((m) => m.sessionId === thread.sessionId)
          .slice(0, limit)
      ),
      listChatThreadReactions: jest.fn(() => []),
      listOwnChatSessionMessageIds: jest.fn(
        (_npub: string, _peer: string, sessionId: string) =>
          storedMessages()
            .filter((m) => m.sessionId === sessionId && m.direction === 'out')
            .map((m) => m.id)
      )
    }
  }
)

// Signature requests have their own tests; here they are only observed.
jest.mock<typeof import('@/utils/chatSignRequests')>(
  '@/utils/chatSignRequests',
  () => ({
    queueChatSignRequests: jest.fn(() => 0),
    settleChatSignRequests: jest.fn()
  })
)
jest.mock<
  Pick<typeof import('@/db/signRequests'), 'listSignRequestsForMessages'>
>('@/db/signRequests', () => ({
  listSignRequestsForMessages: jest.fn(() => [])
}))

// In-memory decrypt-once ledger.
jest.mock<typeof import('@/db/nostrProcessedEvents')>(
  '@/db/nostrProcessedEvents',
  () => {
    const processed = new Set<string>()
    return {
      __processed: processed,
      chatProcessedScope: (npub: string) => `chat:${npub}`,
      clearNostrProcessedEvents: jest.fn(() => {
        processed.clear()
      }),
      countNostrProcessedEvents: jest.fn(() => processed.size),
      getNewestProcessedCreatedAt: jest.fn(() => null),
      getProcessedNostrEventIds: jest.fn(
        (scope: string, ids: string[]) =>
          new Set(ids.filter((id) => processed.has(`${scope}|${id}`)))
      ),
      isNostrEventProcessed: jest.fn((scope: string, id: string) =>
        processed.has(`${scope}|${id}`)
      ),
      markNostrEventsProcessed: jest.fn(
        (scope: string, events: { id: string }[]) => {
          for (const { id } of events) {
            processed.add(`${scope}|${id}`)
          }
        }
      ),
      pruneNostrProcessedEvents: jest.fn()
    }
  }
)

jest.mock<
  Pick<typeof import('@/utils/nostrLifecycle'), 'registerNostrLifecycleHandler'>
>('@/utils/nostrLifecycle', () => ({
  registerNostrLifecycleHandler: jest.fn(() => jest.fn())
}))

import NDK from '@nostr-dev-kit/ndk'
import type { NDKEvent } from '@nostr-dev-kit/ndk'
import { getPublicKey, nip19, nip44, nip59 } from 'nostr-tools'
import { decrypt as nip04Decrypt } from 'nostr-tools/nip04'

import { NostrAPI } from '@/api/nostr'
import {
  NOSTR_CHAT_CATCH_UP_LIMIT,
  NOSTR_CHAT_INITIAL_HISTORY_LIMIT,
  NOSTR_CHAT_KIND4_CLOCK_SKEW_SEC,
  NOSTR_CHAT_SESSIONS_PER_PEER_MAX,
  NOSTR_GIFT_WRAP_TIMESTAMP_JITTER_SEC,
  NOSTR_NIP46_DEFAULT_PERMISSIONS
} from '@/constants/nostr'
import {
  insertChatMessage,
  updateChatMessageStatus
} from '@/db/mutations/nostrChat'
import * as nostrMessageState from '@/db/nostrMessageState'
import { queryClient } from '@/lib/queryClient'
import { clearNostrFollowCache, setNostrFollowCache } from '@/storage/mmkv'
import { useNip46Store } from '@/store/nip46'
import { useNostrChatSettingsStore } from '@/store/nostrChatSettings'
import type { NostrChatGiftWrap } from '@/types/models/Nostr'
import { queueChatSignRequests } from '@/utils/chatSignRequests'
import { NostrNoRelaysError } from '@/utils/errors'
import {
  acquireChatPipeline,
  addChatListener,
  clearRecipientRelaysCache,
  closeActiveChatPipeline,
  deleteChatSessionForEveryone,
  flushChatMessages,
  getChatLiveWindow,
  getChatPipelineApi,
  getChatPipelineStatus,
  ingestChatMessage,
  loadChatThreadItems,
  restartChatPipeline,
  removeChatReactions,
  resendChatMessage,
  resolveChatSessionId,
  sendChatReaction,
  sendNip04Chat,
  sendNip17Chat,
  subscribeToIdentityChat
} from '@/utils/nostrChat'
import { isSignedNdkEvent } from '@/utils/nostrEvent'
import * as nostrPow from '@/utils/nostrPow'

const senderSecretKey = new Uint8Array(32).fill(1)
const senderPubkey = getPublicKey(senderSecretKey)
const senderNpub = nip19.npubEncode(senderPubkey)
const senderNsec = nip19.nsecEncode(senderSecretKey)

const peerSecretKey = new Uint8Array(32).fill(2)
const peerPubkey = getPublicKey(peerSecretKey)
const peerNpub = nip19.npubEncode(peerPubkey)
const peerNsec = nip19.nsecEncode(peerSecretKey)

const sender = { npub: senderNpub, nsec: senderNsec }
const pipelineIdentity = { ...sender, relays: ['wss://test.relay'] }

type StoredMessage = Record<string, unknown>

function unwrapPublished(
  raw: Awaited<ReturnType<NDKEvent['toNostrEvent']>> | undefined,
  secretKey: Uint8Array
) {
  if (!raw || !isSignedNdkEvent(raw)) {
    throw new Error('expected a signed gift wrap')
  }
  return nip59.unwrapEvent(raw, secretKey)
}

const {
  __reactions: reactionStore,
  __sessionStates: sessionStateStore,
  __sessions: sessionStore,
  __store: chatStore
} = jest.requireMock<{
  __reactions: Map<string, StoredMessage>
  __sessionStates: Map<string, StoredMessage>
  __sessions: Map<string, StoredMessage>
  __store: Map<string, StoredMessage>
}>('@/db/mutations/nostrChat')
const { __processed: processedWraps } = jest.requireMock<{
  __processed: Set<string>
}>('@/db/nostrProcessedEvents')

function storedMessages(): StoredMessage[] {
  return [...chatStore.values()]
}

/** Lets the background inbox-routing promise chain settle. */
async function flushBackground() {
  for (let i = 0; i < 5; i += 1) {
    await new Promise((resolve) => {
      setImmediate(resolve)
    })
  }
}

type GiftWrapHandlers = {
  onWrap: (wrap: NostrChatGiftWrap) => void
  shouldUnwrap: (wrap: { createdAt: number; id: string }) => boolean
}

/** Fake pipeline API capturing the gift wrap handlers chat registers. */
function createFakeChatApi() {
  const captured: { handlers?: GiftWrapHandlers } = {}
  const api = new NostrAPI(['wss://test.relay'])
  jest
    .spyOn(api, 'subscribeToChatGiftWraps')
    .mockImplementation(async (_nsec, _npub, handlers) => {
      captured.handlers = handlers
    })
  jest.spyOn(api, 'subscribeToKind4').mockResolvedValue(undefined)
  return { api, captured }
}

function deliverRumor(
  handlers: GiftWrapHandlers | undefined,
  wrapId: string,
  rumor: Record<string, unknown>
) {
  const wrap = { createdAt: Number(rumor.created_at ?? 0), id: wrapId }
  if (handlers === undefined || !handlers.shouldUnwrap(wrap)) {
    return
  }
  handlers.onWrap({
    ...wrap,
    pow: 0,
    rumor: {
      content: '',
      created_at: 0,
      id: '',
      kind: 14,
      pubkey: '',
      tags: [],
      ...rumor
    }
  })
}

type CapturedSubscription = {
  filters: { kinds?: number[]; limit?: number; since?: number }[]
  handlers: Map<string, (...args: unknown[]) => void>
}

/** Records every REQ the real NostrAPI opens on the mocked NDK. */
function captureNdkSubscriptions(): CapturedSubscription[] {
  const subscriptions: CapturedSubscription[] = []
  jest.spyOn(NDK.prototype, 'subscribe').mockImplementation(((
    filters: CapturedSubscription['filters']
  ) => {
    const handlers = new Map<string, (...args: unknown[]) => void>()
    subscriptions.push({ filters, handlers })
    return {
      on: (event: string, handler: (...args: unknown[]) => void) => {
        handlers.set(event, handler)
      },
      stop: jest.fn()
    }
  }) as never)
  return subscriptions
}

function findGiftWrapSubscriptions(subscriptions: CapturedSubscription[]) {
  return subscriptions.filter(
    (sub) => sub.filters[0]?.kinds?.includes(1059) === true
  )
}

describe('nostrChat', () => {
  beforeEach(() => {
    closeActiveChatPipeline()
    flushChatMessages()
    chatStore.clear()
    reactionStore.clear()
    sessionStore.clear()
    sessionStateStore.clear()
    processedWraps.clear()
    clearRecipientRelaysCache()
    // Real mining would make every send slow; one test opts in below.
    useNostrChatSettingsStore.setState({ minInboundPowBits: 0, sendPowBits: 0 })
    jest.restoreAllMocks()
    jest.clearAllMocks()
    // No recipient inbox relays in tests — skip the indexing-relay lookup.
    jest
      .spyOn(NostrAPI.prototype, 'fetchInboxRelaysForNpub')
      .mockResolvedValue([])
    jest
      .spyOn(NostrAPI.prototype, 'publishDmInboxRelayList')
      .mockResolvedValue(undefined)
  })

  it('sendNip17Chat stores an outgoing message then marks it sent', async () => {
    const api = new NostrAPI([])
    const publishSpy = jest
      .spyOn(api, 'publishEvent')
      .mockResolvedValue(undefined)

    await sendNip17Chat(api, sender, peerNpub, 'hello nip17')

    const stored = storedMessages()
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({
      content: 'hello nip17',
      direction: 'out',
      peerPubkey,
      protocol: 'nip17',
      status: 'sent'
    })
    // Two publishes per NIP-17: recipient wrap + sender self copy.
    expect(publishSpy).toHaveBeenCalledTimes(2)
    expect(updateChatMessageStatus).toHaveBeenCalledWith(
      senderNpub,
      stored[0]?.id,
      'sent'
    )
  })

  it('mines the configured proof of work into the peer wrap', async () => {
    useNostrChatSettingsStore.setState({ sendPowBits: 4 })
    const api = new NostrAPI([])
    const published: Awaited<ReturnType<NDKEvent['toNostrEvent']>>[] = []
    jest.spyOn(api, 'publishEvent').mockImplementation(async (event) => {
      published.push(await event.toNostrEvent())
    })

    const result = await sendNip17Chat(api, sender, peerNpub, 'mined')

    const [peerWrap] = published
    expect(
      nostrPow.getCommittedPow({ id: peerWrap?.id ?? '', tags: peerWrap?.tags })
    ).toBeGreaterThanOrEqual(4)
    expect(result).toStrictEqual({ hasPow: true })
  })

  it('sends without proof of work and says so when mining runs out of time', async () => {
    useNostrChatSettingsStore.setState({ sendPowBits: 24 })
    jest
      .spyOn(nostrPow, 'mineEventWithinDeadline')
      .mockImplementation((event) => Promise.resolve(event))
    const api = new NostrAPI([])
    const publish = jest.spyOn(api, 'publishEvent').mockResolvedValue()

    const result = await sendNip17Chat(api, sender, peerNpub, 'too hard')

    expect(result).toStrictEqual({ hasPow: false })
    expect(publish).toHaveBeenCalledTimes(2)
    expect(storedMessages()[0]).toMatchObject({ status: 'sent' })
  })

  it('tags a reply with its parent and stores the parent id', async () => {
    const api = new NostrAPI([])
    const published: Awaited<ReturnType<NDKEvent['toNostrEvent']>>[] = []
    jest.spyOn(api, 'publishEvent').mockImplementation(async (event) => {
      published.push(await event.toNostrEvent())
    })
    const parentId = 'a'.repeat(64)

    await sendNip17Chat(api, sender, peerNpub, 'a reply', {
      replyToId: parentId
    })

    const rumor = unwrapPublished(published[0], peerSecretKey)
    expect(rumor.tags).toContainEqual(['e', parentId, '', 'reply'])
    expect(storedMessages()[0]).toMatchObject({ replyToId: parentId })
  })

  it('deletes a message only when its author asks', async () => {
    const { api, captured } = createFakeChatApi()
    await subscribeToIdentityChat(api, sender)
    const messageId = 'b'.repeat(64)
    deliverRumor(captured.handlers, 'w1', {
      content: 'from peer',
      created_at: 1,
      id: messageId,
      pubkey: peerPubkey,
      tags: [['p', senderPubkey]]
    })
    const deletionFrom = (pubkey: string, wrapId: string) =>
      deliverRumor(captured.handlers, wrapId, {
        id: wrapId.padStart(64, 'd'),
        kind: 5,
        pubkey,
        tags: [
          ['e', messageId],
          ['k', '14']
        ]
      })

    deletionFrom('c'.repeat(64), 'w2')
    expect(storedMessages()).toHaveLength(1)

    deletionFrom(peerPubkey, 'w3')
    expect(storedMessages()).toHaveLength(0)
  })

  describe('reactions', () => {
    const messageId = 'b'.repeat(64)

    async function subscribeWithPeerMessage() {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      deliverRumor(captured.handlers, 'w-msg', {
        content: 'from peer',
        created_at: 1,
        id: messageId,
        pubkey: peerPubkey,
        tags: [['p', senderPubkey]]
      })
      return captured
    }

    function reactionRumor(id: string, pubkey: string, content = '👀') {
      return {
        content,
        created_at: 2,
        id: id.padStart(64, 'e'),
        kind: 7,
        pubkey,
        tags: [
          ['e', messageId],
          ['k', '14']
        ]
      }
    }

    it('stores a reaction as a relation, never as a thread message', async () => {
      const captured = await subscribeWithPeerMessage()
      deliverRumor(captured.handlers, 'w-r1', reactionRumor('a1', peerPubkey))

      expect(storedMessages()).toHaveLength(1)
      expect([...reactionStore.values()]).toStrictEqual([
        expect.objectContaining({
          author: peerPubkey,
          emoji: '👀',
          messageId
        })
      ])
    })

    it('ignores reactions from outside the conversation', async () => {
      const captured = await subscribeWithPeerMessage()
      deliverRumor(
        captured.handlers,
        'w-r2',
        reactionRumor('a2', 'c'.repeat(64))
      )
      expect(reactionStore.size).toBe(0)
    })

    it('leaves a reaction to an unknown message to be read again', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      deliverRumor(
        captured.handlers,
        'w-early',
        reactionRumor('a3', peerPubkey)
      )

      expect(reactionStore.size).toBe(0)
      expect(processedWraps.has(`chat:${senderNpub}|w-early`)).toBe(false)
    })

    it('applies a reaction once its target message arrives', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      deliverRumor(
        captured.handlers,
        'w-ahead',
        reactionRumor('a6', peerPubkey)
      )
      deliverRumor(captured.handlers, 'w-msg', {
        content: 'from peer',
        created_at: 1,
        id: messageId,
        pubkey: peerPubkey,
        tags: [['p', senderPubkey]]
      })

      expect([...reactionStore.values()]).toStrictEqual([
        expect.objectContaining({ author: peerPubkey, messageId })
      ])
      expect(processedWraps.has(`chat:${senderNpub}|w-ahead`)).toBe(true)
    })

    it('removes a reaction only when its author deletes it', async () => {
      const captured = await subscribeWithPeerMessage()
      const rumor = reactionRumor('a4', peerPubkey)
      deliverRumor(captured.handlers, 'w-r4', rumor)
      const deletionFrom = (pubkey: string, wrapId: string) =>
        deliverRumor(captured.handlers, wrapId, {
          id: wrapId.padStart(64, 'd'),
          kind: 5,
          pubkey,
          tags: [
            ['e', rumor.id],
            ['k', '7']
          ]
        })

      deletionFrom('c'.repeat(64), 'w-del1')
      expect(reactionStore.size).toBe(1)
      deletionFrom(peerPubkey, 'w-del2')
      expect(reactionStore.size).toBe(0)
      expect(storedMessages()).toHaveLength(1)
    })

    it('keeps a reaction removed when its deletion arrives first', async () => {
      const tombstones = new Map<string, string>()
      jest
        .spyOn(nostrMessageState, 'tombstoneMessages')
        .mockImplementation((_scope, entries) => {
          for (const { author, messageId: id } of entries) {
            tombstones.set(id, author)
          }
        })
      jest
        .spyOn(nostrMessageState, 'getTombstoneAuthors')
        .mockImplementation(
          (_scope, ids) =>
            new Map(
              ids
                .filter((id) => tombstones.has(id))
                .map((id): [string, string] => [id, tombstones.get(id) ?? ''])
            )
        )
      const captured = await subscribeWithPeerMessage()
      const rumor = reactionRumor('a5', peerPubkey)

      deliverRumor(captured.handlers, 'w-del5', {
        id: 'w-del5'.padStart(64, 'd'),
        kind: 5,
        pubkey: peerPubkey,
        tags: [
          ['e', rumor.id],
          ['k', '7']
        ]
      })
      deliverRumor(captured.handlers, 'w-r5', rumor)

      expect(reactionStore.size).toBe(0)
      expect(processedWraps.has(`chat:${senderNpub}|w-r5`)).toBe(true)
    })

    it('sends a gift-wrapped kind 7 to the peer and keeps it locally', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      deliverRumor(captured.handlers, 'w-msg', {
        content: 'from peer',
        created_at: 1,
        id: messageId,
        pubkey: peerPubkey,
        tags: [['p', senderPubkey]]
      })
      const published: Awaited<ReturnType<NDKEvent['toNostrEvent']>>[] = []
      jest.spyOn(api, 'publishEvent').mockImplementation(async (event) => {
        published.push(await event.toNostrEvent())
      })

      await sendChatReaction(api, sender, peerNpub, messageId, '👍')

      expect(published).toHaveLength(2)
      expect(published[0]?.kind).toBe(1059)
      const rumor = unwrapPublished(published[0], peerSecretKey)
      expect(rumor).toMatchObject({ content: '👍', kind: 7 })
      expect(rumor.tags).toContainEqual(['e', messageId])
      expect(rumor.tags).toContainEqual(['p', peerPubkey])
      expect([...reactionStore.values()]).toStrictEqual([
        expect.objectContaining({ author: senderPubkey, id: rumor.id })
      ])
    })

    it('drops my reaction again when no relay takes it', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      deliverRumor(captured.handlers, 'w-msg', {
        content: 'from peer',
        created_at: 1,
        id: messageId,
        pubkey: peerPubkey,
        tags: [['p', senderPubkey]]
      })
      jest.spyOn(api, 'publishEvent').mockRejectedValue(new Error('down'))

      await expect(
        sendChatReaction(api, sender, peerNpub, messageId, '👍')
      ).rejects.toThrow('down')
      expect(reactionStore.size).toBe(0)
    })

    it('takes reactions back with one gift-wrapped kind 5 naming them', async () => {
      const api = new NostrAPI([])
      const published: Awaited<ReturnType<NDKEvent['toNostrEvent']>>[] = []
      jest.spyOn(api, 'publishEvent').mockImplementation(async (event) => {
        published.push(await event.toNostrEvent())
      })
      const tombstone = jest.spyOn(nostrMessageState, 'tombstoneMessages')
      const reactionIds = ['f'.repeat(64), 'e'.repeat(64)]
      for (const id of reactionIds) {
        reactionStore.set(id, { author: senderPubkey, id })
      }

      await removeChatReactions(api, sender, peerNpub, reactionIds)

      const rumor = unwrapPublished(published[0], peerSecretKey)
      expect(rumor.kind).toBe(5)
      expect(rumor.tags).toContainEqual(['e', reactionIds[0]])
      expect(rumor.tags).toContainEqual(['e', reactionIds[1]])
      expect(reactionStore.size).toBe(0)
      expect(tombstone).toHaveBeenCalledWith(
        `chat:${senderNpub}`,
        reactionIds.map((messageId) => ({ author: senderPubkey, messageId })),
        expect.any(Number)
      )
    })

    it('does not react to a message the peer never got', async () => {
      const api = new NostrAPI([])
      const publish = jest
        .spyOn(api, 'publishEvent')
        .mockRejectedValueOnce(new Error('down'))
        .mockResolvedValue()
      await expect(
        sendNip17Chat(api, sender, peerNpub, 'never delivered')
      ).rejects.toThrow('down')
      const [failed] = storedMessages()
      publish.mockClear()

      await sendChatReaction(api, sender, peerNpub, failed?.id ?? '', '👍')

      expect(publish).not.toHaveBeenCalled()
      expect(reactionStore.size).toBe(0)
    })
  })

  it('sendNip17Chat seals one rumor tagged with the peer for both recipients', async () => {
    const api = new NostrAPI([])
    const published: Awaited<ReturnType<NDKEvent['toNostrEvent']>>[] = []
    jest.spyOn(api, 'publishEvent').mockImplementation(async (event) => {
      published.push(await event.toNostrEvent())
    })

    await sendNip17Chat(api, sender, peerNpub, 'same rumor')

    const [peerWrap, selfWrap] = published
    const peerRumor = unwrapPublished(peerWrap, peerSecretKey)
    const selfRumor = unwrapPublished(selfWrap, senderSecretKey)
    expect(selfRumor.id).toBe(peerRumor.id)
    expect(selfRumor.tags).toStrictEqual([['p', peerPubkey]])
    expect(storedMessages()[0]).toMatchObject({ id: peerRumor.id })
  })

  it('files a synced self copy under the peer thread, deduped by rumor id', async () => {
    const api = new NostrAPI([])
    const published: Awaited<ReturnType<NDKEvent['toNostrEvent']>>[] = []
    jest.spyOn(api, 'publishEvent').mockImplementation(async (event) => {
      published.push(await event.toNostrEvent())
    })
    await sendNip17Chat(api, sender, peerNpub, 'from my phone')
    const [, selfWrap] = published
    const selfRumor = unwrapPublished(selfWrap, senderSecretKey)
    chatStore.clear()

    const { api: otherDevice, captured } = createFakeChatApi()
    await subscribeToIdentityChat(otherDevice, sender)
    deliverRumor(captured.handlers, 'self-wrap', { ...selfRumor })
    deliverRumor(captured.handlers, 'self-wrap-redelivered', { ...selfRumor })

    expect(storedMessages()).toHaveLength(1)
    expect(storedMessages()[0]).toMatchObject({
      content: 'from my phone',
      direction: 'out',
      id: selfRumor.id,
      peerPubkey
    })
  })

  it('sendNip17Chat marks the message failed and rethrows the relay error', async () => {
    const api = new NostrAPI([])
    const relayError = new NostrNoRelaysError('no relays')
    jest.spyOn(api, 'publishEvent').mockRejectedValue(relayError)

    await expect(sendNip17Chat(api, sender, peerNpub, 'hello')).rejects.toBe(
      relayError
    )
    expect(updateChatMessageStatus).toHaveBeenCalledWith(
      senderNpub,
      expect.any(String),
      'failed'
    )
  })

  it('marks sent when base relays reject but the inbox copy lands', async () => {
    jest
      .spyOn(NostrAPI.prototype, 'fetchInboxRelaysForNpub')
      .mockResolvedValue(['wss://peer-inbox.relay'])
    // One prototype mock for all instances: the read-only base relay rejects
    // every write, while the background copy to the inbox relay lands.
    jest
      .spyOn(NostrAPI.prototype, 'publishEvent')
      .mockImplementation(
        async function publishExceptReadOnly(this: NostrAPI): Promise<void> {
          if (this.getRelays().includes('wss://read-only.relay')) {
            throw new Error('read-only')
          }
        }
      )

    const api = new NostrAPI(['wss://read-only.relay'])
    await sendNip17Chat(api, sender, peerNpub, 'hello via inbox')

    expect(updateChatMessageStatus).toHaveBeenCalledWith(
      senderNpub,
      expect.any(String),
      'sent'
    )
  })

  it('routes a wrap copy to announced inbox relays in the background', async () => {
    jest
      .spyOn(NostrAPI.prototype, 'fetchInboxRelaysForNpub')
      .mockResolvedValue(['wss://peer-inbox.relay'])
    const publishSpy = jest
      .spyOn(NostrAPI.prototype, 'publishEvent')
      .mockResolvedValue(undefined)

    const api = new NostrAPI(['wss://base.relay'])
    await sendNip17Chat(api, sender, peerNpub, 'background copy')
    await flushBackground()

    // recipient wrap + self copy on our relays + wrap copy on the inbox relay
    expect(publishSpy).toHaveBeenCalledTimes(3)
  })

  it('caches recipient relays so later sends skip the inbox lookup', async () => {
    const inboxSpy = jest
      .spyOn(NostrAPI.prototype, 'fetchInboxRelaysForNpub')
      .mockResolvedValue(['wss://peer-inbox.relay'])
    jest.spyOn(NostrAPI.prototype, 'publishEvent').mockResolvedValue(undefined)

    const api = new NostrAPI(['wss://base.relay'])
    await sendNip17Chat(api, sender, peerNpub, 'first')
    await flushBackground()
    await sendNip17Chat(api, sender, peerNpub, 'second')
    await flushBackground()

    expect(inboxSpy).toHaveBeenCalledTimes(1)
  })

  it('sendNip04Chat produces a kind-4 event decryptable by the recipient', async () => {
    const api = new NostrAPI([])
    const published: {
      event?: Awaited<ReturnType<typeof NostrAPI.createKind4>>
    } = {}
    jest.spyOn(api, 'publishEvent').mockImplementation(async (event) => {
      published.event = event
    })

    await sendNip04Chat(api, sender, peerNpub, 'secret 🔐')

    const raw = published.event?.toNostrEvent()
    expect(raw?.kind).toBe(4)
    expect(raw?.tags).toContainEqual(['p', peerPubkey])

    const decrypted = nip04Decrypt(
      peerSecretKey,
      String(raw?.pubkey),
      String(raw?.content)
    )
    expect(decrypted).toBe('secret 🔐')
  })

  it('dedupes relay redelivery and delivers one batch per flush', () => {
    const listener = jest.fn<undefined, [unknown[]]>()
    const remove = addChatListener(listener)

    const message = {
      content: 'hi',
      created_at: 1000,
      direction: 'in' as const,
      id: 'dup-id',
      identityNpub: senderNpub,
      peerPubkey,
      protocol: 'nip17' as const,
      read: false,
      status: 'sent' as const
    }
    ingestChatMessage(message)
    ingestChatMessage(message)
    ingestChatMessage({ ...message, id: 'other-id' })
    expect(listener).not.toHaveBeenCalled()
    flushChatMessages()

    expect(insertChatMessage).toHaveBeenCalledTimes(3)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0]?.[0]).toHaveLength(2)
    remove()
  })

  it('subscription ingests kind-14 chat rumors and ignores other wraps', async () => {
    const { api, captured } = createFakeChatApi()
    await subscribeToIdentityChat(api, sender)

    deliverRumor(captured.handlers, 'wrap-1', {
      content: 'hey there',
      created_at: 2000,
      id: 'rumor-1',
      pubkey: peerPubkey
    })
    // label-sync payload — not a chat rumor
    deliverRumor(captured.handlers, 'wrap-2', {
      content: '{}',
      id: 'sync-1',
      kind: 1,
      pubkey: peerPubkey
    })

    const stored = storedMessages()
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({
      content: 'hey there',
      id: 'rumor-1',
      protocol: 'nip17'
    })
    // Both wraps are recorded so neither is decrypted again.
    expect(processedWraps).toStrictEqual(
      new Set([`chat:${senderNpub}|wrap-1`, `chat:${senderNpub}|wrap-2`])
    )
  })

  describe('proof of work required from strangers', () => {
    async function receiveFromPeer() {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      deliverRumor(captured.handlers, 'wrap-stranger', {
        content: 'buy my coin',
        created_at: 2000,
        id: 'rumor-stranger',
        pubkey: peerPubkey
      })
    }

    beforeEach(() => {
      useNostrChatSettingsStore.setState({ minInboundPowBits: 16 })
    })

    afterEach(() => {
      clearNostrFollowCache(senderNpub)
      useNostrChatSettingsStore.getState().clearAll()
    })

    it('drops a message without it from someone we do not follow', async () => {
      setNostrFollowCache(senderNpub, [])

      await receiveFromPeer()

      expect(storedMessages()).toHaveLength(0)
    })

    it('keeps a message from a non-followed sender marked locally trusted', async () => {
      setNostrFollowCache(senderNpub, [])
      useNostrChatSettingsStore
        .getState()
        .setSenderTrust(senderNpub, peerPubkey, 'trusted')

      await receiveFromPeer()

      expect(storedMessages()).toHaveLength(1)
    })

    it('drops a message without PoW from a followed sender marked locally untrusted', async () => {
      setNostrFollowCache(senderNpub, [peerPubkey])
      useNostrChatSettingsStore
        .getState()
        .setSenderTrust(senderNpub, peerPubkey, 'untrusted')

      await receiveFromPeer()

      expect(storedMessages()).toHaveLength(0)
    })

    it('leaves a dropped message to be read again', async () => {
      setNostrFollowCache(senderNpub, [])

      await receiveFromPeer()

      expect(processedWraps).not.toContain(`chat:${senderNpub}|wrap-stranger`)
    })

    it('keeps the message of someone we follow', async () => {
      setNostrFollowCache(senderNpub, [peerPubkey])

      await receiveFromPeer()

      expect(storedMessages()).toHaveLength(1)
    })

    it('keeps every message while the follow list is unknown', async () => {
      clearNostrFollowCache(senderNpub)

      await receiveFromPeer()

      expect(storedMessages()).toHaveLength(1)
    })
  })

  it('ingests NIP-17 self copies as outgoing messages for the tagged peer', async () => {
    const { api, captured } = createFakeChatApi()
    await subscribeToIdentityChat(api, sender)

    deliverRumor(captured.handlers, 'wrap-self-1', {
      content: 'sent from my other device',
      created_at: 3000,
      id: 'self-rumor-1',
      pubkey: senderPubkey,
      tags: [['p', peerPubkey]]
    })
    // Another client's self copy: a relay hint serialised as null and a
    // malformed tag must not hide the peer.
    deliverRumor(captured.handlers, 'wrap-self-2', {
      content: 'sent from another client',
      created_at: 3001,
      id: 'self-rumor-2',
      pubkey: senderPubkey,
      tags: [
        ['p', peerPubkey, null],
        ['subject', 5]
      ]
    })

    const stored = storedMessages()
    expect(stored).toHaveLength(2)
    expect(stored[0]).toMatchObject({
      content: 'sent from my other device',
      direction: 'out',
      peerPubkey,
      read: true
    })
    expect(stored[1]).toMatchObject({
      content: 'sent from another client',
      direction: 'out',
      peerPubkey
    })
  })

  it('ingests incoming chat rumors whose tags are malformed', async () => {
    const { api, captured } = createFakeChatApi()
    await subscribeToIdentityChat(api, sender)

    deliverRumor(captured.handlers, 'wrap-bad-tags', {
      content: 'hello despite bad tags',
      created_at: 4000,
      id: 'rumor-bad-tags',
      pubkey: peerPubkey,
      tags: [null]
    })

    expect(storedMessages()).toHaveLength(1)
    expect(storedMessages()[0]).toMatchObject({
      content: 'hello despite bad tags',
      direction: 'in',
      peerPubkey
    })
  })

  it('wraps NIP-17 content as UTF-8 without URI encoding', () => {
    const text = 'café 你好 🔐'
    const wrap = NostrAPI.createKind1059(sender.nsec, peerNpub, text)
    const rumor = nip59.unwrapEvent(wrap.toNostrEvent(), peerSecretKey)

    expect(rumor.content).toBe(text)
  })

  describe('live window', () => {
    it('fetches a bounded recent window when nothing is stored', () => {
      expect(getChatLiveWindow(senderNpub, 'nip17')).toStrictEqual({
        limit: NOSTR_CHAT_INITIAL_HISTORY_LIMIT
      })
    })

    it('catches up from the newest stored message per protocol', () => {
      ingestChatMessage({
        content: 'kind 4',
        created_at: 50_000,
        direction: 'in',
        id: 'k4',
        identityNpub: senderNpub,
        peerPubkey,
        protocol: 'nip04',
        read: false,
        status: 'sent'
      })

      expect(getChatLiveWindow(senderNpub, 'nip04')).toStrictEqual({
        limit: NOSTR_CHAT_CATCH_UP_LIMIT,
        since: 50_000 - NOSTR_CHAT_KIND4_CLOCK_SKEW_SEC
      })
    })
  })

  describe('pipeline over the relay adapter', () => {
    it('reopening sends since = newest stored message and never decrypts a wrap twice', async () => {
      const subscriptions = captureNdkSubscriptions()
      const decryptSpy = jest.spyOn(nip44.v2, 'decrypt')
      const wrap = NostrAPI.createKind1059(
        peerNsec,
        senderNpub,
        'decrypt me once'
      )

      const first = acquireChatPipeline(pipelineIdentity)
      await first.ready
      const [firstSub] = findGiftWrapSubscriptions(subscriptions)
      expect(firstSub?.filters[0]).toMatchObject({
        limit: NOSTR_CHAT_INITIAL_HISTORY_LIMIT
      })
      expect(firstSub?.filters[0]?.since).toBeUndefined()
      firstSub?.handlers.get('event')?.(wrap)
      expect(decryptSpy).toHaveBeenCalledTimes(2)
      const [message] = storedMessages()
      expect(message).toMatchObject({ content: 'decrypt me once' })
      first.release()

      const second = acquireChatPipeline(pipelineIdentity)
      await second.ready
      const [, secondSub] = findGiftWrapSubscriptions(subscriptions)
      expect(secondSub?.filters[0]).toMatchObject({
        limit: NOSTR_CHAT_CATCH_UP_LIMIT,
        since:
          Number(message?.created_at) - NOSTR_GIFT_WRAP_TIMESTAMP_JITTER_SEC
      })
      secondSub?.handlers.get('event')?.(wrap)

      expect(decryptSpy).toHaveBeenCalledTimes(2)
      expect(storedMessages()).toHaveLength(1)
      second.release()
    })

    it('skips stored kind-4 events before decrypting them', async () => {
      const subscriptions = captureNdkSubscriptions()
      const event = await NostrAPI.createKind4(
        peerNsec,
        senderNpub,
        'kind 4 once'
      )
      const lease = acquireChatPipeline(pipelineIdentity)
      await lease.ready
      const kind4Sub = subscriptions.find(
        (sub) => sub.filters[0]?.kinds?.includes(4) === true
      )

      kind4Sub?.handlers.get('event')?.(event)
      await flushBackground()
      expect(storedMessages()[0]).toMatchObject({ content: 'kind 4 once' })
      expect(insertChatMessage).toHaveBeenCalledTimes(1)

      kind4Sub?.handlers.get('event')?.(event)
      await flushBackground()

      expect(insertChatMessage).toHaveBeenCalledTimes(1)
      lease.release()
    })
  })

  describe('pipeline ref counting', () => {
    beforeEach(() => {
      jest
        .spyOn(NostrAPI.prototype, 'subscribeToChatGiftWraps')
        .mockResolvedValue(undefined)
      jest
        .spyOn(NostrAPI.prototype, 'subscribeToKind4')
        .mockResolvedValue(undefined)
    })

    it('releasing a lease twice never drops another screen hold', async () => {
      const listScreen = acquireChatPipeline(pipelineIdentity)
      const threadScreen = acquireChatPipeline(pipelineIdentity)
      await listScreen.ready

      listScreen.release()
      listScreen.release()
      expect(getChatPipelineApi(senderNpub)).not.toBeNull()

      threadScreen.release()
      expect(getChatPipelineApi(senderNpub)).toBeNull()
    })

    it('does not leak the pipeline if released during acquire', async () => {
      const finish: { subscribe?: () => void } = {}
      jest
        .spyOn(NostrAPI.prototype, 'subscribeToChatGiftWraps')
        .mockImplementation(
          async () =>
            new Promise((resolve) => {
              finish.subscribe = () => {
                resolve(undefined)
              }
            })
        )
      const closeSpy = jest.spyOn(NostrAPI.prototype, 'closeAllSubscriptions')

      const lease = acquireChatPipeline(pipelineIdentity)
      lease.release()
      finish.subscribe?.()
      await lease.ready

      expect(getChatPipelineApi(senderNpub)).toBeNull()
      expect(getChatPipelineStatus(senderNpub).state).toBe('idle')
      expect(closeSpy).toHaveBeenCalledWith()
    })
  })

  describe('pipeline errors', () => {
    it('surfaces a subscribe failure and does not keep the pipeline live', async () => {
      const subscribeSpy = jest
        .spyOn(NostrAPI.prototype, 'subscribeToChatGiftWraps')
        .mockRejectedValue(new NostrNoRelaysError('offline'))
      jest
        .spyOn(NostrAPI.prototype, 'subscribeToKind4')
        .mockResolvedValue(undefined)

      const lease = acquireChatPipeline(pipelineIdentity)
      await lease.ready

      expect(getChatPipelineStatus(senderNpub)).toStrictEqual({
        errorCode: 'noRelays',
        state: 'error'
      })
      expect(getChatPipelineApi(senderNpub)).toBeNull()

      subscribeSpy.mockResolvedValue(undefined)
      await restartChatPipeline(senderNpub)

      expect(getChatPipelineStatus(senderNpub).state).toBe('live')
      expect(getChatPipelineApi(senderNpub)).not.toBeNull()
      lease.release()
    })
  })

  describe('sessions', () => {
    const sessionId = 'c'.repeat(32)
    const otherSessionId = 'd'.repeat(32)

    function createCapturingApi() {
      const api = new NostrAPI([])
      const published: Awaited<ReturnType<NDKEvent['toNostrEvent']>>[] = []
      jest.spyOn(api, 'publishEvent').mockImplementation(async (event) => {
        published.push(await event.toNostrEvent())
      })
      return { api, published }
    }

    it('sends the default session without a session tag', async () => {
      const { api, published } = createCapturingApi()

      await sendNip17Chat(api, sender, peerNpub, 'plain')

      const rumor = unwrapPublished(published[0], peerSecretKey)
      expect(rumor.tags.some((tag) => tag[0] === 'session')).toBe(false)
      expect(storedMessages()[0]).toMatchObject({ sessionId: '' })
    })

    it('tags a session message and names the session on its first message', async () => {
      sessionStore.set(sessionId, {
        archived: false,
        createdAt: 1,
        identityNpub: senderNpub,
        peerPubkey,
        sessionId,
        title: 'Release 1.4'
      })
      const { api, published } = createCapturingApi()

      await sendNip17Chat(api, sender, peerNpub, 'first', { sessionId })
      await sendNip17Chat(api, sender, peerNpub, 'second', { sessionId })

      const first = unwrapPublished(published[0], peerSecretKey)
      expect(first.tags).toContainEqual(['session', sessionId])
      expect(first.tags).toContainEqual(['subject', 'Release 1.4'])
      const second = unwrapPublished(published[2], peerSecretKey)
      expect(second.tags).toContainEqual(['session', sessionId])
      expect(second.tags.some((tag) => tag[0] === 'subject')).toBe(false)
    })

    it('files an incoming message under its session and records it', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)

      deliverRumor(captured.handlers, 'w1', {
        content: 'in a session',
        created_at: 10,
        id: 'a'.repeat(64),
        pubkey: peerPubkey,
        tags: [
          ['p', senderPubkey],
          ['session', sessionId],
          ['subject', 'Agent task']
        ]
      })

      expect(storedMessages()[0]).toMatchObject({ sessionId })
      expect(sessionStore.get(sessionId)).toMatchObject({
        title: 'Agent task'
      })
    })

    it('files a malformed session tag under the default session', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)

      deliverRumor(captured.handlers, 'w1', {
        content: 'odd',
        created_at: 10,
        id: 'a'.repeat(64),
        pubkey: peerPubkey,
        tags: [
          ['p', senderPubkey],
          ['session', 'NOT-HEX']
        ]
      })

      expect(storedMessages()[0]).toMatchObject({ sessionId: '' })
      expect(sessionStore.size).toBe(0)
    })

    it('files an untagged reply under its parent session', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      const parentId = 'a'.repeat(64)
      deliverRumor(captured.handlers, 'w1', {
        content: 'question',
        created_at: 10,
        id: parentId,
        pubkey: senderPubkey,
        tags: [
          ['p', peerPubkey],
          ['session', sessionId]
        ]
      })

      deliverRumor(captured.handlers, 'w2', {
        content: 'answer from an agent without session support',
        created_at: 11,
        id: 'b'.repeat(64),
        pubkey: peerPubkey,
        tags: [
          ['p', senderPubkey],
          ['e', parentId]
        ]
      })

      expect(chatStore.get('b'.repeat(64))).toMatchObject({ sessionId })
    })

    it('refuses new sessions past the per-peer cap', async () => {
      for (let i = 0; i < NOSTR_CHAT_SESSIONS_PER_PEER_MAX; i += 1) {
        sessionStore.set(String(i), {})
      }
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)

      deliverRumor(captured.handlers, 'w1', {
        content: 'spam',
        created_at: 10,
        id: 'a'.repeat(64),
        pubkey: peerPubkey,
        tags: [
          ['p', senderPubkey],
          ['session', otherSessionId]
        ]
      })

      expect(storedMessages()).toHaveLength(0)
      expect(processedWraps.size).toBe(1)
    })

    it('resolves the tag first, then the parent, then the default', () => {
      expect(resolveChatSessionId(sessionId, otherSessionId)).toBe(sessionId)
      expect(resolveChatSessionId(null, otherSessionId)).toBe(otherSessionId)
      expect(resolveChatSessionId(null, null)).toBe('')
    })

    it('never lets a malformed tag inherit the parent session', () => {
      expect(resolveChatSessionId('', otherSessionId)).toBe('')
    })

    it('keeps the subject on a retry when the first send failed', async () => {
      sessionStore.set(sessionId, {
        archived: false,
        createdAt: 1,
        identityNpub: senderNpub,
        peerPubkey,
        sessionId,
        title: 'Release 1.4'
      })
      const failing = new NostrAPI([])
      jest
        .spyOn(failing, 'publishEvent')
        .mockRejectedValue(new Error('relay down'))
      await expect(
        sendNip17Chat(failing, sender, peerNpub, 'first', { sessionId })
      ).rejects.toThrow('relay down')
      const { api, published } = createCapturingApi()

      await sendNip17Chat(api, sender, peerNpub, 'retry', { sessionId })

      expect(unwrapPublished(published[0], peerSecretKey).tags).toContainEqual([
        'subject',
        'Release 1.4'
      ])
    })

    it('names a session from a subject that arrives after it', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)

      deliverRumor(captured.handlers, 'w2', {
        content: 'second, delivered first',
        created_at: 11,
        id: 'b'.repeat(64),
        pubkey: peerPubkey,
        tags: [
          ['p', senderPubkey],
          ['session', sessionId]
        ]
      })
      deliverRumor(captured.handlers, 'w1', {
        content: 'first',
        created_at: 10,
        id: 'a'.repeat(64),
        pubkey: peerPubkey,
        tags: [
          ['p', senderPubkey],
          ['session', sessionId],
          ['subject', 'Agent task']
        ]
      })

      expect(sessionStore.get(sessionId)).toMatchObject({
        title: 'Agent task'
      })
    })

    it('keeps a title the user set when a late subject arrives', async () => {
      sessionStore.set(sessionId, {
        sessionId,
        title: 'Mine',
        titleLocked: true
      })
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)

      deliverRumor(captured.handlers, 'w1', {
        content: 'first',
        created_at: 10,
        id: 'a'.repeat(64),
        pubkey: peerPubkey,
        tags: [
          ['p', senderPubkey],
          ['session', sessionId],
          ['subject', 'Theirs']
        ]
      })

      expect(sessionStore.get(sessionId)).toMatchObject({ title: 'Mine' })
    })

    it('files a reply with a malformed session tag under the default session', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      const parentId = 'a'.repeat(64)
      deliverRumor(captured.handlers, 'w1', {
        content: 'question',
        created_at: 10,
        id: parentId,
        pubkey: senderPubkey,
        tags: [
          ['p', peerPubkey],
          ['session', sessionId]
        ]
      })

      deliverRumor(captured.handlers, 'w2', {
        content: 'odd reply',
        created_at: 11,
        id: 'b'.repeat(64),
        pubkey: peerPubkey,
        tags: [
          ['p', senderPubkey],
          ['e', parentId],
          ['session', 'NOT-HEX']
        ]
      })

      expect(chatStore.get('b'.repeat(64))).toMatchObject({ sessionId: '' })
    })

    it('deletes only our own messages of a session for everyone and tags the session', async () => {
      sessionStore.set(sessionId, { sessionId })
      const { api, published } = createCapturingApi()
      await sendNip17Chat(api, sender, peerNpub, 'mine', { sessionId })
      const ownId = storedMessages()[0]?.id
      chatStore.set('peer-msg', {
        direction: 'in',
        id: 'peer-msg',
        peerPubkey,
        sessionId
      })
      published.length = 0

      await deleteChatSessionForEveryone(api, sender, peerNpub, sessionId)

      const deletion = unwrapPublished(published[0], peerSecretKey)
      expect(deletion.kind).toBe(5)
      expect(deletion.tags).toContainEqual(['e', ownId])
      expect(deletion.tags).toContainEqual(['session', sessionId])
      expect(deletion.tags).not.toContainEqual(['e', 'peer-msg'])
      expect(chatStore.has('peer-msg')).toBe(true)
    })

    it('takes the relay copies back even when our own deletion returns first', async () => {
      sessionStore.set(sessionId, { sessionId })
      const { api, published } = createCapturingApi()
      await sendNip17Chat(api, sender, peerNpub, 'mine', { sessionId })
      published.length = 0
      const wrapId = 'e'.repeat(64)
      const readWraps = jest
        .spyOn(nostrMessageState, 'getMessageWraps')
        .mockReturnValue([{ recipientPubkey: peerPubkey, wrapId }])
      jest.spyOn(api, 'publishEvent').mockImplementation(async (event) => {
        published.push(await event.toNostrEvent())
        readWraps.mockReturnValue([])
      })

      await deleteChatSessionForEveryone(api, sender, peerNpub, sessionId)

      const wrapDeletions = published.filter((event) => event.kind === 5)
      expect(wrapDeletions).toHaveLength(1)
      expect(wrapDeletions[0]?.tags).toContainEqual(['e', wrapId])
    })

    it('still sends a session-tagged kind 5 when we have no sent messages in the session', async () => {
      sessionStore.set(sessionId, { sessionId })
      const { api, published } = createCapturingApi()

      await deleteChatSessionForEveryone(api, sender, peerNpub, sessionId)

      const deletion = unwrapPublished(published[0], peerSecretKey)
      expect(deletion.kind).toBe(5)
      expect(deletion.tags).toContainEqual(['session', sessionId])
      expect(deletion.tags.filter((tag) => tag[0] === 'e')).toStrictEqual([])
    })

    it('drops the local session when our own device sends a session-tagged kind 5', async () => {
      sessionStore.set(sessionId, { sessionId })
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      const invalidate = jest.spyOn(queryClient, 'invalidateQueries')
      deliverRumor(captured.handlers, 'w-del-own', {
        content: '',
        created_at: 1_700_000_000,
        id: 'd'.repeat(64),
        kind: 5,
        pubkey: senderPubkey,
        tags: [
          ['p', peerPubkey],
          ['session', sessionId]
        ]
      })

      expect(sessionStore.has(sessionId)).toBe(false)
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ['nostrChat', sender.npub]
      })
    })

    it('revokes a signer lent in a session deleted from another device', async () => {
      sessionStore.set(sessionId, { sessionId })
      useNip46Store.getState().addSession({
        clientPubkey: 'c'.repeat(64),
        createdAt: 0,
        id: 'lent-signer',
        lastActiveAt: 0,
        origin: { kind: 'chat', peerPubkey, sessionId },
        permissions: { ...NOSTR_NIP46_DEFAULT_PERMISSIONS },
        relays: [],
        signerNpub: sender.npub
      })
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      deliverRumor(captured.handlers, 'w-del-lent', {
        content: '',
        created_at: 1_700_000_000,
        id: 'f'.repeat(64),
        kind: 5,
        pubkey: senderPubkey,
        tags: [
          ['p', peerPubkey],
          ['session', sessionId]
        ]
      })

      expect(useNip46Store.getState().sessions).toStrictEqual([])
    })

    it('keeps the local session when a peer sends a session-tagged kind 5', async () => {
      sessionStore.set(sessionId, { sessionId })
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      deliverRumor(captured.handlers, 'w-del-peer', {
        content: '',
        created_at: 1_700_000_000,
        id: 'e'.repeat(64),
        kind: 5,
        pubkey: peerPubkey,
        tags: [
          ['p', senderPubkey],
          ['session', sessionId]
        ]
      })

      expect(sessionStore.has(sessionId)).toBe(true)
    })

    it('ingests a NIP-17 kind 15 encrypted image rumor into its session', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      const imageId = 'f'.repeat(64)
      deliverRumor(captured.handlers, 'w-img-15', {
        content: 'https://nostr.download/blob',
        created_at: 1_700_000_000,
        id: imageId,
        kind: 15,
        pubkey: peerPubkey,
        tags: [
          ['p', senderPubkey],
          ['session', sessionId],
          ['file-type', 'image/png'],
          ['encryption-algorithm', 'aes-gcm'],
          ['decryption-key', '11'.repeat(32)],
          ['decryption-nonce', '22'.repeat(12)]
        ]
      })

      const stored = chatStore.get(imageId) as
        | { content: string; sessionId: string }
        | undefined
      expect(stored?.sessionId).toBe(sessionId)
      expect(stored?.content).toMatch(/^ss-nip17-file:/)
    })

    it('hands a peer message in a session to the signing queue, never our own copy', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      const tags = [
        ['p', senderPubkey],
        ['session', sessionId],
        ['sign_request', '{}']
      ]

      deliverRumor(captured.handlers, 'w1', {
        content: 'please sign',
        created_at: 10,
        id: 'a'.repeat(64),
        pubkey: peerPubkey,
        tags
      })
      deliverRumor(captured.handlers, 'w2', {
        content: 'my own copy',
        created_at: 11,
        id: 'b'.repeat(64),
        pubkey: senderPubkey,
        tags: [
          ['p', peerPubkey],
          ['session', sessionId]
        ]
      })

      expect(queueChatSignRequests).toHaveBeenCalledTimes(1)
      expect(queueChatSignRequests).toHaveBeenCalledWith('please sign', tags, {
        identityNpub: senderNpub,
        messageId: 'a'.repeat(64),
        ownPubkey: senderPubkey,
        peerPubkey,
        receivedAt: expect.any(Number),
        requestedAt: 10,
        sessionId
      })
    })
  })

  describe('agent reports', () => {
    const sessionId = 'c'.repeat(32)
    const cost = {
      amount: 271.67,
      requests: 9,
      tokens: { output: 5210 },
      unit: 'sat',
      v: 1
    }
    const model = { id: 'claude-opus-5.5', provider: 'routstr', v: 1 }
    const state = {
      session: { model, spent: { amount: 874, unit: 'sat' } },
      v: 1
    }

    function stateTags(extra: string[][] = []): string[][] {
      return [
        ['d', 'nip17-session-state'],
        ['p', senderPubkey],
        ['session', sessionId],
        ...extra
      ]
    }

    function storedState(author = peerPubkey) {
      return sessionStateStore.get(`${sessionId}|${author}`)
    }

    async function subscribeWithSession() {
      sessionStore.set(sessionId, { sessionId })
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      return captured
    }

    it('keeps the cost and model tags of a reply', async () => {
      const captured = await subscribeWithSession()

      deliverRumor(captured.handlers, 'w1', {
        content: 'done',
        created_at: 10,
        id: 'a'.repeat(64),
        pubkey: peerPubkey,
        tags: [
          ['p', senderPubkey],
          ['session', sessionId],
          ['agent_cost', JSON.stringify(cost)],
          ['agent_model', JSON.stringify(model)]
        ]
      })

      expect(storedMessages()[0]).toMatchObject({
        agentCost: cost,
        agentModel: model
      })
    })

    it('ignores agent tags on our own copies', async () => {
      const captured = await subscribeWithSession()

      deliverRumor(captured.handlers, 'w1', {
        content: 'mine',
        created_at: 10,
        id: 'a'.repeat(64),
        pubkey: senderPubkey,
        tags: [
          ['p', peerPubkey],
          ['session', sessionId],
          ['agent_cost', JSON.stringify(cost)]
        ]
      })

      expect(storedMessages()[0]).not.toHaveProperty('agentCost')
    })

    it('stores the peer document for a known session, newest wins', async () => {
      const captured = await subscribeWithSession()
      const newer = { ...state, session: { ...state.session, busy: true } }

      deliverRumor(captured.handlers, 'w2', {
        content: JSON.stringify(newer),
        created_at: 20,
        id: 'b'.repeat(64),
        kind: 30_078,
        pubkey: peerPubkey,
        tags: stateTags()
      })
      deliverRumor(captured.handlers, 'w1', {
        content: JSON.stringify(state),
        created_at: 10,
        id: 'a'.repeat(64),
        kind: 30_078,
        pubkey: peerPubkey,
        tags: stateTags()
      })

      expect(storedState()).toMatchObject({ createdAt: 20, sessionId })
      expect(JSON.parse(String(storedState()?.content))).toMatchObject({
        session: { busy: true }
      })
      expect(storedMessages()).toHaveLength(0)
    })

    it('drops a document for a session that does not exist', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)

      deliverRumor(captured.handlers, 'w1', {
        content: JSON.stringify(state),
        created_at: 10,
        id: 'a'.repeat(64),
        kind: 30_078,
        pubkey: peerPubkey,
        tags: stateTags()
      })

      expect(sessionStateStore.size).toBe(0)
      expect(sessionStore.size).toBe(0)
    })

    it('takes a default session document only from someone we wrote to', async () => {
      const { api, captured } = createFakeChatApi()
      await subscribeToIdentityChat(api, sender)
      const defaultTags = [
        ['d', 'nip17-session-state'],
        ['p', senderPubkey]
      ]

      deliverRumor(captured.handlers, 'w1', {
        content: JSON.stringify(state),
        created_at: 10,
        id: 'a'.repeat(64),
        kind: 30_078,
        pubkey: peerPubkey,
        tags: defaultTags
      })
      expect(sessionStateStore.size).toBe(0)

      chatStore.set('mine', { direction: 'out', id: 'mine', peerPubkey })
      deliverRumor(captured.handlers, 'w2', {
        content: JSON.stringify(state),
        created_at: 11,
        id: 'b'.repeat(64),
        kind: 30_078,
        pubkey: peerPubkey,
        tags: defaultTags
      })
      expect(sessionStateStore.get(`|${peerPubkey}`)).toMatchObject({
        sessionId: ''
      })
    })

    it('ignores our own documents, other d tags, other recipients and bad content', async () => {
      const captured = await subscribeWithSession()
      const rumors = [
        { pubkey: senderPubkey, tags: stateTags() },
        {
          pubkey: peerPubkey,
          tags: [
            ['d', 'other-app'],
            ['p', senderPubkey],
            ['session', sessionId]
          ]
        },
        {
          pubkey: peerPubkey,
          tags: [
            ['d', 'nip17-session-state'],
            ['p', peerPubkey],
            ['session', sessionId]
          ]
        },
        { content: '{"v":2}', pubkey: peerPubkey, tags: stateTags() },
        {
          created_at: Math.floor(Date.now() / 1000) + 3600,
          pubkey: peerPubkey,
          tags: stateTags()
        }
      ]

      for (const [index, rumor] of rumors.entries()) {
        deliverRumor(captured.handlers, `w${index}`, {
          content: JSON.stringify(state),
          created_at: 10 + index,
          id: String(index).repeat(64),
          kind: 30_078,
          ...rumor
        })
      }

      expect(sessionStateStore.size).toBe(0)
      expect(processedWraps.size).toBe(rumors.length)
    })
  })

  describe('resendChatMessage', () => {
    it('publishes the same NIP-17 rumor again, with its reply and session', async () => {
      const api = new NostrAPI(['wss://test.relay'])
      const publishSpy = jest
        .spyOn(api, 'publishEvent')
        .mockRejectedValueOnce(new Error('offline'))
        .mockRejectedValueOnce(new Error('offline'))

      await expect(
        sendNip17Chat(api, sender, peerNpub, 'retry me', {
          replyToId: 'parent-1',
          sessionId: 'sess-1'
        })
      ).rejects.toThrow('offline')

      const failed = storedMessages()
      expect(failed).toHaveLength(1)
      expect(failed[0]).toMatchObject({
        content: 'retry me',
        replyToId: 'parent-1',
        sessionId: 'sess-1',
        status: 'failed'
      })
      const failedId = String(failed[0].id)

      // A new rumor would get a new id by now.
      const anHourLater = Date.now() + 3_600_000
      jest.spyOn(Date, 'now').mockReturnValue(anHourLater)
      const published: Awaited<ReturnType<NDKEvent['toNostrEvent']>>[] = []
      publishSpy.mockImplementation(async (event) => {
        published.push(await event.toNostrEvent())
      })

      await expect(
        resendChatMessage(api, sender, failedId)
      ).resolves.toStrictEqual({ hasPow: true })

      const after = storedMessages()
      expect(after).toHaveLength(1)
      expect(after[0]).toMatchObject({
        content: 'retry me',
        id: failedId,
        replyToId: 'parent-1',
        sessionId: 'sess-1',
        status: 'sent'
      })
      const rumor = unwrapPublished(published[0], peerSecretKey)
      expect(rumor.id).toBe(failedId)
      expect(rumor.content).toBe('retry me')
      expect(rumor.tags).toContainEqual(['e', 'parent-1', '', 'reply'])
      expect(rumor.tags).toContainEqual(['session', 'sess-1'])
    })

    it('publishes the session title again when the failed message carried it', async () => {
      sessionStore.set('sess-1', { sessionId: 'sess-1', title: 'Release 1.4' })
      const api = new NostrAPI(['wss://test.relay'])
      const publishSpy = jest
        .spyOn(api, 'publishEvent')
        .mockRejectedValue(new Error('offline'))
      await expect(
        sendNip17Chat(api, sender, peerNpub, 'first', { sessionId: 'sess-1' })
      ).rejects.toThrow('offline')
      const failedId = String(storedMessages()[0].id)

      const published: Awaited<ReturnType<NDKEvent['toNostrEvent']>>[] = []
      publishSpy.mockImplementation(async (event) => {
        published.push(await event.toNostrEvent())
      })
      // Once another message is delivered, new sends leave the title out.
      await sendNip17Chat(api, sender, peerNpub, 'second', {
        sessionId: 'sess-1'
      })
      published.length = 0
      await resendChatMessage(api, sender, failedId)

      const rumor = unwrapPublished(published[0], peerSecretKey)
      expect(rumor.id).toBe(failedId)
      expect(rumor.tags).toContainEqual(['subject', 'Release 1.4'])
    })

    it('does not resend a message whose extra tags are not stored', async () => {
      const api = new NostrAPI(['wss://test.relay'])
      const publishSpy = jest
        .spyOn(api, 'publishEvent')
        .mockRejectedValue(new Error('offline'))
      await expect(
        sendNip17Chat(api, sender, peerNpub, 'Signed 1 of 1', {
          extraTags: [['sign_response', '{}']]
        })
      ).rejects.toThrow('offline')
      const failedId = String(storedMessages()[0].id)
      publishSpy.mockClear()

      const [item] = loadChatThreadItems(
        {
          identityNpub: senderNpub,
          peerPubkey,
          protocol: 'nip17',
          sessionId: ''
        },
        10
      )
      expect(item).toMatchObject({ failed: true })
      expect(item.canResend).toBeUndefined()
      await expect(resendChatMessage(api, sender, failedId)).resolves.toBeNull()
      expect(publishSpy).not.toHaveBeenCalled()
      expect(storedMessages()[0].status).toBe('failed')
    })

    it('shows the message as pending and refuses a second resend meanwhile', async () => {
      const api = new NostrAPI(['wss://test.relay'])
      const publishSpy = jest
        .spyOn(api, 'publishEvent')
        .mockRejectedValue(new Error('offline'))
      await expect(
        sendNip17Chat(api, sender, peerNpub, 'once')
      ).rejects.toThrow('offline')
      const failedId = String(storedMessages()[0].id)
      publishSpy.mockReset()
      publishSpy.mockResolvedValue()

      const resending = resendChatMessage(api, sender, failedId)

      expect(storedMessages()[0].status).toBe('pending')
      await expect(resendChatMessage(api, sender, failedId)).resolves.toBeNull()
      await resending
      expect(storedMessages()[0].status).toBe('sent')
      // One wrap for the peer and one for our own devices.
      expect(publishSpy).toHaveBeenCalledTimes(2)
    })

    it('re-sends a failed NIP-04 message and drops the old failed row', async () => {
      const api = new NostrAPI(['wss://test.relay'])
      const publishSpy = jest
        .spyOn(api, 'publishEvent')
        .mockRejectedValueOnce(new Error('offline'))

      await expect(
        sendNip04Chat(api, sender, peerNpub, 'retry nip04')
      ).rejects.toThrow('offline')

      const failedId = String(storedMessages()[0].id)
      publishSpy.mockResolvedValueOnce(undefined)

      await resendChatMessage(api, sender, failedId)

      expect(storedMessages()).toStrictEqual([
        expect.objectContaining({
          content: 'retry nip04',
          protocol: 'nip04',
          status: 'sent'
        })
      ])
    })

    it('keeps the failed NIP-04 message until its replacement is ready', async () => {
      const api = new NostrAPI(['wss://test.relay'])
      jest.spyOn(api, 'publishEvent').mockRejectedValue(new Error('offline'))
      await expect(
        sendNip04Chat(api, sender, peerNpub, 'do not lose me')
      ).rejects.toThrow('offline')
      const failedId = String(storedMessages()[0].id)
      jest
        .spyOn(NostrAPI, 'createKind4')
        .mockRejectedValueOnce(new Error('mining failed'))

      const resending = resendChatMessage(api, sender, failedId)

      expect(storedMessages()).toStrictEqual([
        expect.objectContaining({ id: failedId, status: 'pending' })
      ])
      await expect(resending).rejects.toThrow('mining failed')
      expect(storedMessages()).toStrictEqual([
        expect.objectContaining({
          content: 'do not lose me',
          id: failedId,
          status: 'failed'
        })
      ])
    })

    it('keeps a single failed row when resend fails again', async () => {
      const api = new NostrAPI(['wss://test.relay'])
      jest.spyOn(api, 'publishEvent').mockRejectedValue(new Error('still down'))

      await expect(
        sendNip17Chat(api, sender, peerNpub, 'flaky')
      ).rejects.toThrow('still down')
      const firstId = String(storedMessages()[0].id)

      await expect(resendChatMessage(api, sender, firstId)).rejects.toThrow(
        'still down'
      )

      expect(storedMessages()).toStrictEqual([
        expect.objectContaining({
          content: 'flaky',
          id: firstId,
          status: 'failed'
        })
      ])
    })

    it('ignores messages that are not failed outgoing messages', async () => {
      const api = new NostrAPI(['wss://test.relay'])
      const publishSpy = jest.spyOn(api, 'publishEvent').mockResolvedValue()

      chatStore.set('sent-id', {
        content: 'already sent',
        created_at: 1,
        direction: 'out',
        id: 'sent-id',
        identityNpub: senderNpub,
        peerPubkey,
        protocol: 'nip17',
        read: true,
        sessionId: '',
        status: 'sent'
      })

      await resendChatMessage(api, sender, 'sent-id')
      await resendChatMessage(api, sender, 'missing-id')

      expect(publishSpy).not.toHaveBeenCalled()
    })
  })
})
