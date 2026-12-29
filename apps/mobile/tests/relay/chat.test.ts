import { nip44 } from 'nostr-tools'

import { clearNdkRegistry } from '@/api/ndkRegistry'
import { NostrAPI } from '@/api/nostr'
import { resetRelayHealth } from '@/api/nostrRelayHealth'
import {
  NOSTR_CHAT_CATCH_UP_LIMIT,
  NOSTR_GIFT_WRAP_TIMESTAMP_JITTER_SEC
} from '@/constants/nostr'
import { MS_PER_SECOND } from '@/constants/time'
import { updateChatMessageStatus } from '@/db/mutations/nostrChat'
import {
  getChatSessionState,
  listChatConversations,
  listChatThread
} from '@/db/queries/nostrChat'
import {
  acquireChatPipeline,
  clearRecipientRelaysCache,
  closeActiveChatPipeline,
  getChatPipelineStatus,
  resendChatMessage,
  sendNip17Chat
} from '@/utils/nostrChat'
import type { ChatIdentity } from '@/utils/nostrChat'
import { startChatSession } from '@/utils/nostrChatSessions'

import {
  createTestIdentity,
  wrapChatMessage,
  wrapRumor
} from './support/identities'
import type { TestIdentity } from './support/identities'
import { resetNodeNitroSqlite } from './support/nodeNitroSqlite'
import { startTestRelay } from './support/testRelay'
import type { TestRelay } from './support/testRelay'
import { delay, waitFor } from './support/waitFor'

const STORED_MESSAGE_COUNT = 50
const HISTORY_AGE_SEC = 600
const GIFT_WRAP_KIND = 1059
const THREAD_LIMIT = 500
const CHAT_WAIT_MS = 20_000
const OTHER_DEVICE_WAIT_MS = 5000
const REFUSED_CONNECT_WAIT_MS = 30_000
const SCENARIO_TIMEOUT_MS = 60_000
const SETTLE_MS = 500
const NIP44_LAYERS_PER_WRAP = 2
const CHAT_KIND = 14
const APPLICATION_KIND = 30_078

function nowSec() {
  return Math.floor(Date.now() / MS_PER_SECOND)
}

function chatIdentity(identity: TestIdentity, relays: string[]): ChatIdentity {
  return { npub: identity.npub, nsec: identity.nsec, relays }
}

function thread(owner: TestIdentity, peer: TestIdentity, sessionId = '') {
  return listChatThread(
    {
      identityNpub: owner.npub,
      peerPubkey: peer.pubkey,
      protocol: 'nip17',
      sessionId
    },
    THREAD_LIMIT
  )
}

function giftWrapReqsFor(relay: TestRelay, recipient: TestIdentity) {
  return relay
    .reqLog()
    .filter(({ filters }) =>
      filters.some(
        (filter) =>
          filter.kinds?.includes(GIFT_WRAP_KIND) &&
          filter['#p']?.includes(recipient.pubkey)
      )
    )
}

function waitForPipelineState(
  identity: TestIdentity,
  state: 'error' | 'live',
  timeoutMs = CHAT_WAIT_MS
) {
  return waitFor(() => getChatPipelineStatus(identity.npub).state === state, {
    label: `pipeline ${state}`,
    timeoutMs
  })
}

describe('chat pipeline against the test relay', () => {
  const state: { relay?: TestRelay } = {}

  function relay() {
    if (!state.relay) {
      throw new Error('relay not started')
    }
    return state.relay
  }

  beforeEach(async () => {
    resetRelayHealth()
    clearRecipientRelaysCache()
    // Inbox relay discovery would reach the public indexing relays.
    jest
      .spyOn(NostrAPI.prototype, 'fetchInboxRelaysForNpub')
      .mockResolvedValue([])
    state.relay = await startTestRelay()
  })

  afterEach(async () => {
    closeActiveChatPipeline()
    clearNdkRegistry()
    await state.relay?.stop()
    jest.restoreAllMocks()
  })

  afterAll(() => {
    resetNodeNitroSqlite()
  })

  it(
    'reopening a chat catches up with since and decrypts no stored wrap again',
    async () => {
      const owner = createTestIdentity()
      const peer = createTestIdentity()
      const base = nowSec() - HISTORY_AGE_SEC
      const createdAts = Array.from(
        { length: STORED_MESSAGE_COUNT },
        (_, index) => base + index
      )
      relay().seed(
        createdAts.map((createdAt, index) =>
          wrapChatMessage(peer, owner, createdAt, `message ${index}`)
        )
      )
      const identity = chatIdentity(owner, [relay().url])
      const decrypt = jest.spyOn(nip44.v2, 'decrypt')

      const first = acquireChatPipeline(identity)
      await first.ready
      await waitFor(() => thread(owner, peer).length === STORED_MESSAGE_COUNT, {
        label: 'history stored',
        timeoutMs: CHAT_WAIT_MS
      })
      await delay(SETTLE_MS)
      first.release()

      expect(decrypt).toHaveBeenCalledTimes(
        STORED_MESSAGE_COUNT * NIP44_LAYERS_PER_WRAP
      )
      expect(
        giftWrapReqsFor(relay(), owner)[0]?.filters[0]?.since
      ).toBeUndefined()

      decrypt.mockClear()
      const reqsBeforeReopen = giftWrapReqsFor(relay(), owner).length
      const second = acquireChatPipeline(identity)
      await second.ready
      await waitForPipelineState(owner, 'live')
      await delay(SETTLE_MS)
      second.release()

      const [reopenFilter] =
        giftWrapReqsFor(relay(), owner).at(reqsBeforeReopen)?.filters ?? []
      const newest = createdAts.at(-1) ?? 0
      expect(reopenFilter?.since).toBe(
        newest - NOSTR_GIFT_WRAP_TIMESTAMP_JITTER_SEC
      )
      expect(reopenFilter?.limit).toBe(NOSTR_CHAT_CATCH_UP_LIMIT)
      expect(decrypt).not.toHaveBeenCalled()
      expect(thread(owner, peer)).toHaveLength(STORED_MESSAGE_COUNT)
    },
    SCENARIO_TIMEOUT_MS
  )

  it(
    'reports noRelays while the relay refuses and goes live on retry once it is back',
    async () => {
      const owner = createTestIdentity()
      const identity = chatIdentity(owner, [relay().url])
      relay().setFault({ type: 'refuse' })

      const refused = acquireChatPipeline(identity)
      await refused.ready

      expect(getChatPipelineStatus(owner.npub)).toStrictEqual({
        errorCode: 'noRelays',
        state: 'error'
      })

      relay().setFault(null)
      const retry = acquireChatPipeline(identity)
      await retry.ready
      await waitForPipelineState(owner, 'live')

      expect(giftWrapReqsFor(relay(), owner)).toHaveLength(1)
      retry.release()
      refused.release()
    },
    SCENARIO_TIMEOUT_MS + REFUSED_CONNECT_WAIT_MS
  )

  async function sendBetweenTwoIdentities() {
    const sender = createTestIdentity()
    const receiver = createTestIdentity()
    const text = `hello over nip17 ${Date.now()}`
    const lease = acquireChatPipeline(chatIdentity(receiver, [relay().url]))
    await lease.ready
    await waitForPipelineState(receiver, 'live')

    await sendNip17Chat(
      new NostrAPI([relay().url]),
      chatIdentity(sender, [relay().url]),
      receiver.npub,
      text
    )
    await waitFor(() => thread(receiver, sender).length === 1, {
      label: 'message received',
      timeoutMs: CHAT_WAIT_MS
    })
    lease.release()
    return { receiver, sender, text }
  }

  it(
    'delivers a NIP-17 message sent through the relay to the receiving identity',
    async () => {
      const { receiver, sender, text } = await sendBetweenTwoIdentities()

      expect(thread(receiver, sender)).toMatchObject([
        {
          content: text,
          direction: 'in',
          peerPubkey: sender.pubkey,
          read: false,
          status: 'sent'
        }
      ])
      expect(thread(sender, receiver)).toMatchObject([
        { content: text, direction: 'out', status: 'sent' }
      ])
    },
    SCENARIO_TIMEOUT_MS
  )

  it(
    'resends a message marked failed after the peer got it without a duplicate',
    async () => {
      const { receiver, sender, text } = await sendBetweenTwoIdentities()
      const [{ id }] = thread(sender, receiver)
      // What an app killed before the relay answered leaves behind.
      updateChatMessageStatus(sender.npub, id, 'failed')
      const lease = acquireChatPipeline(chatIdentity(receiver, [relay().url]))
      await lease.ready
      await waitForPipelineState(receiver, 'live')

      await resendChatMessage(
        new NostrAPI([relay().url]),
        chatIdentity(sender, [relay().url]),
        id
      )
      await delay(SETTLE_MS)
      lease.release()

      expect(thread(sender, receiver)).toMatchObject([
        { content: text, id, status: 'sent' }
      ])
      expect(thread(receiver, sender)).toMatchObject([{ content: text, id }])
    },
    SCENARIO_TIMEOUT_MS
  )

  // NIP-17 seals the same rumor (p = peer) for every recipient, sender
  // included, so the self copy lands in the peer thread on other devices.
  it(
    "files the sender's self copy under the peer thread on the sender's other device",
    async () => {
      const { receiver, sender, text } = await sendBetweenTwoIdentities()
      resetNodeNitroSqlite()

      const otherDevice = acquireChatPipeline(
        chatIdentity(sender, [relay().url])
      )
      await otherDevice.ready
      await waitFor(() => thread(sender, receiver).length === 1, {
        label: 'self copy synced',
        timeoutMs: OTHER_DEVICE_WAIT_MS
      }).catch(() => undefined)
      otherDevice.release()

      expect(thread(sender, receiver)).toMatchObject([
        { content: text, direction: 'out', status: 'sent' }
      ])
      expect(thread(sender, sender)).toHaveLength(0)
    },
    SCENARIO_TIMEOUT_MS
  )

  it(
    'keeps two sessions with the same peer apart on both sides',
    async () => {
      const user = createTestIdentity()
      const agent = createTestIdentity()
      const agentLease = acquireChatPipeline(chatIdentity(agent, [relay().url]))
      await agentLease.ready
      await waitForPipelineState(agent, 'live')
      const api = new NostrAPI([relay().url])
      const userIdentity = chatIdentity(user, [relay().url])
      const release = startChatSession(user.npub, agent.pubkey, 'Release')

      await sendNip17Chat(api, userIdentity, agent.npub, 'main chat')
      await sendNip17Chat(api, userIdentity, agent.npub, 'build 1.4', {
        sessionId: release.sessionId
      })
      await waitFor(
        () =>
          thread(agent, user).length === 1 &&
          thread(agent, user, release.sessionId).length === 1,
        { label: 'both sessions received', timeoutMs: CHAT_WAIT_MS }
      )
      agentLease.release()

      expect(thread(agent, user)).toMatchObject([{ content: 'main chat' }])
      expect(thread(agent, user, release.sessionId)).toMatchObject([
        { content: 'build 1.4', sessionId: release.sessionId }
      ])
      const conversations = listChatConversations(agent.npub, 'nip17')
      expect(conversations).toHaveLength(2)
      expect(conversations).toStrictEqual(
        expect.arrayContaining([
          expect.objectContaining({ sessionId: '', unreadCount: 1 }),
          expect.objectContaining({
            sessionId: release.sessionId,
            title: 'Release',
            unreadCount: 1
          })
        ])
      )
    },
    SCENARIO_TIMEOUT_MS
  )

  it(
    'stores what an agent reports for a session: reply cost and newest state',
    async () => {
      const user = createTestIdentity()
      const agent = createTestIdentity()
      const session = startChatSession(user.npub, agent.pubkey, 'Task')
      const base = nowSec() - HISTORY_AGE_SEC
      const sessionTags = [
        ['p', user.pubkey],
        ['session', session.sessionId]
      ]
      const stateTags = [['d', 'nip17-session-state'], ...sessionTags]
      const cost = { amount: 272, requests: 9, unit: 'sat', v: 1 }
      const model = { id: 'claude-opus-5.5', provider: 'routstr', v: 1 }
      function stateDocument(spent: number) {
        return JSON.stringify({
          session: { model, spent: { amount: spent, unit: 'sat' } },
          v: 1
        })
      }
      relay().seed([
        wrapRumor(agent, user, {
          content: 'done',
          createdAt: base,
          kind: CHAT_KIND,
          tags: [
            ...sessionTags,
            ['agent_cost', JSON.stringify(cost)],
            ['agent_model', JSON.stringify(model)]
          ]
        }),
        wrapRumor(agent, user, {
          content: stateDocument(900),
          createdAt: base + 2,
          kind: APPLICATION_KIND,
          tags: stateTags
        }),
        wrapRumor(agent, user, {
          content: stateDocument(500),
          createdAt: base + 1,
          kind: APPLICATION_KIND,
          tags: stateTags
        })
      ])

      const lease = acquireChatPipeline(chatIdentity(user, [relay().url]))
      await lease.ready
      await waitFor(
        () =>
          getChatSessionState(
            user.npub,
            agent.pubkey,
            session.sessionId,
            agent.pubkey
          ) !== null,
        { label: 'session state stored', timeoutMs: CHAT_WAIT_MS }
      )
      await delay(SETTLE_MS)
      lease.release()

      expect(thread(user, agent, session.sessionId)).toMatchObject([
        { agentCost: cost, agentModel: model, content: 'done' }
      ])
      expect(
        getChatSessionState(
          user.npub,
          agent.pubkey,
          session.sessionId,
          agent.pubkey
        )
      ).toMatchObject({
        state: { session: { spent: { amount: 900 } } },
        updatedAt: base + 2
      })
      expect(listChatConversations(user.npub, 'nip17')).toHaveLength(1)
    },
    SCENARIO_TIMEOUT_MS
  )
})
