import NDK, { NDKEvent } from '@nostr-dev-kit/ndk'
import type { NostrEvent as NDKNostrEvent } from '@nostr-dev-kit/ndk'
import { getPublicKey } from 'nostr-tools'
import * as nostrKinds from 'nostr-tools/kinds'
import { z } from 'zod'

import { findNdkForRelays } from '@/api/ndkRegistry'
import { NostrAPI } from '@/api/nostr'
import {
  createChatRumor,
  createDerivedGiftWrap,
  createDerivedWrapDeletion,
  restoreRumor,
  toNdkEvent
} from '@/api/nostrGiftWrap'
import type { NostrRumor } from '@/api/nostrGiftWrap'
import {
  NOSTR_CHAT_CATCH_UP_LIMIT,
  NOSTR_CHAT_DEFAULT_SESSION_ID,
  NOSTR_CHAT_HELD_REACTIONS_MAX,
  NOSTR_CHAT_HISTORY_PAGE_LIMIT,
  NOSTR_CHAT_INITIAL_HISTORY_LIMIT,
  NOSTR_CHAT_KIND4_CLOCK_SKEW_SEC,
  NOSTR_CHAT_SESSIONS_PER_PEER_MAX,
  NOSTR_CHAT_STATE_D_TAG,
  NOSTR_CHAT_STATE_FUTURE_SKEW_SEC,
  NOSTR_DEFAULT_FETCH_TIMEOUT_MS,
  NOSTR_GIFT_WRAP_TIMESTAMP_JITTER_SEC,
  NOSTR_HEX_PUBKEY_RE,
  NOSTR_PROFILE_CACHE_TTL_SECS,
  NOSTR_UI_FLUSH_INTERVAL_MS
} from '@/constants/nostr'
import {
  adoptChatSessionSubject,
  deleteChatMessages,
  deleteChatReactions,
  deleteChatSession,
  failInterruptedChatSends,
  insertChatMessage,
  insertChatReaction,
  insertChatSession,
  markChatThreadRead,
  upsertChatSessionState,
  updateChatMessageStatus
} from '@/db/mutations/nostrChat'
import { getCachedProfile } from '@/db/nostrCache'
import {
  deleteMessageWraps,
  getMessageWraps,
  getTombstoneAuthors,
  recordMessageWraps,
  tombstoneMessages
} from '@/db/nostrMessageState'
import type { NostrMessageWrap } from '@/db/nostrMessageState'
import {
  chatProcessedScope,
  isNostrEventProcessed,
  markNostrEventsProcessed
} from '@/db/nostrProcessedEvents'
import {
  countChatSessions,
  getChatMessage,
  getChatReplyParent,
  getChatReplyParentSessionId,
  getChatSession,
  getNewestSentChatMessageCreatedAt,
  hasDeliveredChatSessionMessage,
  getOldestChatMessageCreatedAt,
  hasChatMessage,
  hasOutgoingChatMessage,
  listChatConversations,
  listChatReplies,
  listChatThread,
  listChatThreadReactions,
  listOwnChatSessionMessageIds
} from '@/db/queries/nostrChat'
import { listSignRequestsForMessages } from '@/db/signRequests'
import type { AuthorDisplayInfo } from '@/hooks/useNostrMessage'
import { queryClient } from '@/lib/queryClient'
import { t } from '@/locales'
import { getNostrFollowCache } from '@/storage/mmkv'
import { useNostrStore } from '@/store/nostr'
import { useNostrChatSettingsStore } from '@/store/nostrChatSettings'
import { Colors } from '@/styles'
import type {
  NostrChatConversationItem,
  NostrChatEventRef,
  NostrChatGiftWrap,
  NostrChatMessage,
  NostrChatPipelineStatus,
  NostrChatProtocol,
  NostrChatReaction,
  NostrChatThreadItem,
  NostrChatThreadRef,
  NostrDM,
  NostrSignRequest,
  NostrKind4ChatEvent,
  NostrSubscriptionWindow
} from '@/types/models/Nostr'
import {
  queueChatSignRequests,
  settleChatSignRequests
} from '@/utils/chatSignRequests'
import { NostrPublishError } from '@/utils/errors'
import { formatNpub } from '@/utils/format'
import {
  getPubKeyHexFromNpub,
  getSecretFromNsec,
  safeNpubEncode
} from '@/utils/nostr'
import {
  parseAgentReplyTags,
  parseSessionStateContent
} from '@/utils/nostrChatAgent'
import { isInboundMessageAllowed } from '@/utils/nostrChatFilter'
import {
  isEncryptedChatImageContent,
  parseNip17ImageRumor,
  serializeEncryptedChatImage
} from '@/utils/nostrChatImages'
import {
  buildChatReactionDeletionTags,
  buildChatReactionTags,
  getReactionTargetId,
  groupReactionsByMessage,
  parseReactionEmoji
} from '@/utils/nostrChatReactions'
import { revokeLentSigners } from '@/utils/nostrChatSessions'
import {
  buildMessageDeletionTags,
  buildReplyTag,
  buildSessionDeletionTags,
  buildSessionTag,
  buildSubjectTag,
  getDeletionTargetIds,
  getReplyToId,
  getSessionId,
  getSubject,
  isChatSessionId
} from '@/utils/nostrChatTags'
import { getNostrContactsRelays } from '@/utils/nostrContacts'
import { getNostrErrorCode } from '@/utils/nostrErrorMessage'
import { getNostrTagValue } from '@/utils/nostrEvent'
import { registerNostrLifecycleHandler } from '@/utils/nostrLifecycle'
import { meetsPowTarget } from '@/utils/nostrPow'
import { isNonEmptyString } from '@/utils/string'
import { nowInSeconds } from '@/utils/time'

const NOSTR_CHAT_RUMOR_KIND = nostrKinds.PrivateDirectMessage
const NOSTR_CHAT_FILE_RUMOR_KIND = nostrKinds.FileMessage

/** Kind 14 (chat message) or kind 15 (NIP-17 encrypted file) rumor fields. */
const Nip17ChatRumorSchema = z.object({
  content: z.string(),
  created_at: z.number().optional(),
  id: z.string().min(1),
  kind: z.union([
    z.literal(NOSTR_CHAT_RUMOR_KIND),
    z.literal(NOSTR_CHAT_FILE_RUMOR_KIND)
  ]),
  pubkey: z.string().min(1),
  tags: z.unknown().optional()
})

type Nip17ChatRumor = z.infer<typeof Nip17ChatRumorSchema>

/** Kind 5 rumor: a gift-wrapped request to delete chat messages. */
const Nip17DeletionRumorSchema = z.object({
  id: z.string().min(1),
  kind: z.literal(nostrKinds.EventDeletion),
  pubkey: z.string().min(1),
  tags: z.unknown().optional()
})

type Nip17DeletionRumor = z.infer<typeof Nip17DeletionRumorSchema>

/** Kind 7 rumor: a NIP-25 reaction to a chat message, inside a NIP-17 wrap. */
const Nip17ReactionRumorSchema = z.object({
  content: z.string(),
  created_at: z.number().optional(),
  id: z.string().min(1),
  kind: z.literal(nostrKinds.Reaction),
  pubkey: z.string().min(1),
  tags: z.unknown().optional()
})

type Nip17ReactionRumor = z.infer<typeof Nip17ReactionRumorSchema>

/** Kind 30078 rumor: an agent's session state document, never published bare. */
const Nip17SessionStateRumorSchema = z.object({
  content: z.string(),
  created_at: z.number().int().nonnegative(),
  id: z.string().min(1),
  kind: z.literal(nostrKinds.Application),
  pubkey: z.string().min(1),
  tags: z.unknown().optional()
})

type Nip17SessionStateRumor = z.infer<typeof Nip17SessionStateRumorSchema>

type ChatIdentity = {
  npub: string
  nsec: string
  relays?: string[]
}

const nostrChatQueryKeys = {
  archivedSessions: (identityNpub: string, peerPubkey: string) => [
    'nostrChat',
    identityNpub,
    'archivedSessions',
    peerPubkey
  ],
  conversations: (identityNpub: string, protocol: NostrChatProtocol) => [
    'nostrChat',
    identityNpub,
    'conversations',
    protocol
  ],
  identity: (identityNpub: string) => ['nostrChat', identityNpub],
  message: (identityNpub: string, messageId: string) => [
    'nostrChat',
    identityNpub,
    'message',
    messageId
  ],
  profiles: (peersKey: string, relaysKey: string) => [
    'nostrChatProfiles',
    peersKey,
    relaysKey
  ],
  session: (identityNpub: string, peerPubkey: string, sessionId: string) => [
    'nostrChat',
    identityNpub,
    'session',
    peerPubkey,
    sessionId
  ],
  sessionState: (
    identityNpub: string,
    peerPubkey: string,
    sessionId: string
  ) => ['nostrChat', identityNpub, 'sessionState', peerPubkey, sessionId],
  thread: (thread: NostrChatThreadRef, limit: number) => [
    'nostrChat',
    thread.identityNpub,
    'thread',
    thread.protocol,
    thread.peerPubkey,
    thread.sessionId,
    limit
  ]
}

type ChatListener = (messages: NostrChatMessage[]) => void

const chatListeners = new Set<ChatListener>()
const pendingChatMessages: NostrChatMessage[] = []
const chatFlushTimer: { current: ReturnType<typeof setTimeout> | null } = {
  current: null
}

function addChatListener(listener: ChatListener): () => void {
  chatListeners.add(listener)
  return () => {
    chatListeners.delete(listener)
  }
}

function invalidateChatQueries(identityNpub: string): void {
  void queryClient.invalidateQueries({
    queryKey: nostrChatQueryKeys.identity(identityNpub)
  })
}

/**
 * Delivers buffered messages in one batch so a history replay of hundreds of
 * events reruns the conversation and thread queries once, not per message.
 */
function flushChatMessages(): void {
  if (chatFlushTimer.current) {
    clearTimeout(chatFlushTimer.current)
    chatFlushTimer.current = null
  }
  const batch = pendingChatMessages.splice(0)
  if (batch.length === 0) {
    return
  }
  for (const identityNpub of new Set(batch.map((m) => m.identityNpub))) {
    invalidateChatQueries(identityNpub)
  }
  for (const listener of chatListeners) {
    try {
      listener(batch)
    } catch {
      // A broken listener must not break ingest for everyone else.
    }
  }
}

function scheduleChatFlush(): void {
  if (chatFlushTimer.current) {
    return
  }
  chatFlushTimer.current = setTimeout(
    flushChatMessages,
    NOSTR_UI_FLUSH_INTERVAL_MS
  )
}

/** Persists and buffers for the UI; redelivery is deduped by INSERT OR IGNORE. */
function ingestChatMessage(message: NostrChatMessage): boolean {
  const inserted = insertChatMessage(message)
  if (inserted) {
    pendingChatMessages.push(message)
    scheduleChatFlush()
  }
  return inserted
}

/**
 * Resolves where to publish a DM for a recipient: their announced inbox
 * relays (kind 10050 / 10002, looked up on the indexing relays) unioned with
 * the caller's base set. Falls back to the base set when the recipient never
 * announced or the lookup fails.
 */
export async function resolveRecipientRelays(
  recipientNpub: string,
  baseRelays: string[]
): Promise<string[]> {
  try {
    const lookup = new NostrAPI(NostrAPI.INDEXING_RELAYS)
    const inbox = await lookup.fetchInboxRelaysForNpub(recipientNpub)
    lookup.closeAllSubscriptions()
    if (inbox.length > 0) {
      return [...new Set([...inbox, ...baseRelays])]
    }
  } catch {
    // Offline or no relay list published — base relays only.
  }
  return baseRelays
}

/**
 * Session cache of recipient relay unions (base ∪ announced inbox) so repeat
 * sends skip the indexing-relay lookup entirely.
 */
const recipientRelaysCache = new Map<string, string[]>()

/** Test hook: drops cached recipient relay lookups between tests. */
function clearRecipientRelaysCache(): void {
  recipientRelaysCache.clear()
}

/**
 * Publishes an already-signed event to extra relays without blocking the
 * sender's flow. Resolves true when at least one relay accepted the event.
 */
async function publishEventToRelaysInBackground(
  rawEvent: NDKNostrEvent,
  relayUrls: string[]
): Promise<boolean> {
  if (relayUrls.length === 0) {
    return false
  }
  const api = new NostrAPI(relayUrls)
  try {
    const event = new NDKEvent(
      new NDK({ autoConnectUserRelays: false, enableOutboxModel: false }),
      rawEvent
    )
    await api.publishEvent(event)
    return true
  } catch {
    // Best-effort copy; relay failures must not affect the sender's flow.
    return false
  } finally {
    api.closeAllSubscriptions()
  }
}

/**
 * Routes a copy of the wrap toward the recipient's announced inbox relays.
 * Results are cached per session so repeat sends skip the lookup. Resolves
 * true when the wrap reached at least one inbox-only relay.
 */
async function routeWrapToRecipientInbox(
  peerNpub: string,
  baseRelays: string[],
  wrapRaw: NDKNostrEvent
): Promise<boolean> {
  try {
    const cached = recipientRelaysCache.get(peerNpub)
    const relays =
      cached ?? (await resolveRecipientRelays(peerNpub, baseRelays))
    if (!cached) {
      recipientRelaysCache.set(peerNpub, relays)
    }
    return await publishEventToRelaysInBackground(
      wrapRaw,
      relays.filter((url) => !baseRelays.includes(url))
    )
  } catch {
    // Offline or unreachable inbox relays — the base publish may still land.
    return false
  }
}

/**
 * Resolves true as soon as any task succeeds; false only when every task
 * failed. Lets a fast base-relay publish win while still falling back to
 * slower inbox-relay delivery when base relays reject writes.
 */
async function anySucceeded(tasks: Promise<boolean>[]): Promise<boolean> {
  try {
    await Promise.any(
      tasks.map(async (task) => {
        if (!(await task)) {
          throw new Error('publish failed')
        }
      })
    )
    return true
  } catch {
    return false
  }
}

type PublishOutcome = { error?: unknown; ok: boolean }

/** `hasPow` is false when mining ran out of time and the message went without. */
type ChatSendResult = { hasPow: boolean }

async function publishWithOutcome(
  api: NostrAPI,
  event: NDKEvent
): Promise<PublishOutcome> {
  try {
    await api.publishEvent(event)
    return { ok: true }
  } catch (error) {
    return { error, ok: false }
  }
}

async function isPublished(outcome: Promise<PublishOutcome>): Promise<boolean> {
  const { ok } = await outcome
  return ok
}

function chatScope(identityNpub: string): string {
  return chatProcessedScope(identityNpub)
}

type Nip17Delivery = {
  peerNpub: string
  peerPubkey: string
  senderSecretKey: Uint8Array
}

function resolveNip17Delivery(
  identity: ChatIdentity,
  peerNpub: string
): Nip17Delivery {
  const peerPubkey = getPubKeyHexFromNpub(peerNpub)
  if (peerPubkey === null) {
    throw new Error('Invalid peer npub')
  }
  const senderSecretKey = getSecretFromNsec(identity.nsec)
  if (!senderSecretKey) {
    throw new Error('Invalid identity nsec')
  }
  return { peerNpub, peerPubkey, senderSecretKey }
}

function buildNip17RumorTags(
  peerPubkey: string,
  extraTags: string[][]
): string[][] {
  return [['p', peerPubkey], ...extraTags]
}

/**
 * NIP-17 seals ONE rumor (p = peer) for every recipient, sender included.
 * The self copy therefore carries the peer and the same rumor id, so the
 * sender's other devices file it under the peer thread and both sides store
 * the message under one id. (nostr-tools' nip17.wrapManyEvents builds a
 * separate rumor per recipient, so it is not used.)
 */
function createNip17Rumor(
  { peerPubkey, senderSecretKey }: Nip17Delivery,
  kind: number,
  content: string,
  extraTags: string[][] = []
): NostrRumor {
  return createChatRumor({
    content,
    kind,
    senderSecretKey,
    tags: buildNip17RumorTags(peerPubkey, extraTags)
  })
}

/**
 * Wraps the rumor for the peer (mined to the configured proof of work) and
 * for ourselves, and records both wrap ids so they can be deleted later.
 */
async function wrapNip17Rumor(
  identity: ChatIdentity,
  delivery: Nip17Delivery,
  rumor: NostrRumor
) {
  const { peerPubkey, senderSecretKey } = delivery
  const ownPubkey = getPublicKey(senderSecretKey)
  const { sendPowBits } = useNostrChatSettingsStore.getState()
  const wrap = await createDerivedGiftWrap(rumor, senderSecretKey, peerPubkey, {
    powBits: sendPowBits
  })
  const selfWrap = await createDerivedGiftWrap(
    rumor,
    senderSecretKey,
    ownPubkey
  )
  recordMessageWraps(chatScope(identity.npub), rumor.id, [
    { recipientPubkey: peerPubkey, wrapId: wrap.id },
    { recipientPubkey: ownPubkey, wrapId: selfWrap.id }
  ])
  return {
    hasPow: meetsPowTarget(wrap, sendPowBits),
    selfWrap: toNdkEvent(selfWrap),
    wrap: toNdkEvent(wrap)
  }
}

/**
 * Races our own relays against the recipient's announced inbox relays: the
 * first successful publish counts as delivered. Base sets made of read-only
 * indexing relays reject writes, so the inbox copy must count. Losing the
 * self copy only delays sync to our other devices.
 */
async function publishNip17Rumor(
  api: NostrAPI,
  identity: ChatIdentity,
  delivery: Nip17Delivery,
  rumor: NostrRumor
): Promise<ChatSendResult & PublishOutcome> {
  const { hasPow, selfWrap, wrap } = await wrapNip17Rumor(
    identity,
    delivery,
    rumor
  )
  const baseRelays = api.getRelays()
  const wrapRaw = await wrap.toNostrEvent()
  const basePublish = publishWithOutcome(api, wrap)
  const inboxPublish = routeWrapToRecipientInbox(
    delivery.peerNpub,
    baseRelays,
    wrapRaw
  )
  const selfPublish = publishWithOutcome(api, selfWrap)

  const delivered = await anySucceeded([isPublished(basePublish), inboxPublish])
  await selfPublish
  if (delivered) {
    return { hasPow, ok: true }
  }
  const { error } = await basePublish
  return { error, hasPow, ok: false }
}

/** Publishes a message stored as pending and settles its status. */
async function deliverNip17Chat(
  api: NostrAPI,
  identity: ChatIdentity,
  delivery: Nip17Delivery,
  rumor: NostrRumor
): Promise<ChatSendResult> {
  const outcome = await publishNip17Rumor(api, identity, delivery, rumor).catch(
    (error: unknown) => ({ error, hasPow: false, ok: false })
  )
  if (!outcome.ok) {
    updateChatMessageStatus(identity.npub, rumor.id, 'failed')
    throw outcome.error instanceof Error
      ? outcome.error
      : new NostrPublishError([])
  }
  updateChatMessageStatus(identity.npub, rumor.id, 'sent')
  return { hasPow: outcome.hasPow }
}

type Nip17SendOptions = {
  /** Machine-readable tags next to the text, e.g. a sign response. */
  extraTags?: string[][]
  replyToId?: string
  sessionId?: string
}

/** The default session carries no tag, so it stays the thread every other client shows. */
function buildNip17ChatTags(
  {
    extraTags = [],
    replyToId,
    sessionId = NOSTR_CHAT_DEFAULT_SESSION_ID
  }: Nip17SendOptions,
  subject?: string
): string[][] {
  const tags = [...(replyToId ? [buildReplyTag(replyToId)] : []), ...extraTags]
  if (sessionId === NOSTR_CHAT_DEFAULT_SESSION_ID) {
    return tags
  }
  return [
    ...tags,
    buildSessionTag(sessionId),
    ...(subject ? [buildSubjectTag(subject)] : [])
  ]
}

/**
 * A session's first message also names it with the NIP-17 subject, so clients
 * without sessions still show a title. It rides along until the peer has one
 * of our messages in the session: a first send that failed doesn't use it up.
 */
function getUndeliveredSubject(
  identityNpub: string,
  peerPubkey: string,
  sessionId: string
): string | undefined {
  const session = getChatSession(identityNpub, peerPubkey, sessionId)
  return session !== null &&
    !hasDeliveredChatSessionMessage(identityNpub, peerPubkey, sessionId)
    ? session.title
    : undefined
}

async function sendNip17Chat(
  api: NostrAPI,
  identity: ChatIdentity,
  peerNpub: string,
  text: string,
  options: Nip17SendOptions = {}
): Promise<ChatSendResult> {
  const { replyToId, sessionId = NOSTR_CHAT_DEFAULT_SESSION_ID } = options
  const delivery = resolveNip17Delivery(identity, peerNpub)
  const rumor = createNip17Rumor(
    delivery,
    NOSTR_CHAT_RUMOR_KIND,
    text,
    buildNip17ChatTags(
      options,
      getUndeliveredSubject(identity.npub, delivery.peerPubkey, sessionId)
    )
  )

  const message: NostrChatMessage = {
    content: text,
    created_at: rumor.created_at,
    direction: 'out',
    id: rumor.id,
    identityNpub: identity.npub,
    peerPubkey: delivery.peerPubkey,
    protocol: 'nip17',
    read: true,
    replyToId,
    sessionId,
    status: 'pending'
  }
  ingestChatMessage(message)
  flushChatMessages()
  return await deliverNip17Chat(api, identity, delivery, rumor)
}

type Nip04SendOptions = {
  /** Failed message this one takes the place of. */
  replacesId?: string
}

async function sendNip04Chat(
  api: NostrAPI,
  identity: ChatIdentity,
  peerNpub: string,
  text: string,
  { replacesId }: Nip04SendOptions = {}
): Promise<ChatSendResult> {
  const peerPubkey = getPubKeyHexFromNpub(peerNpub)
  if (peerPubkey === null) {
    throw new Error('Invalid peer npub')
  }

  const { sendPowBits } = useNostrChatSettingsStore.getState()
  const event = await NostrAPI.createKind4(
    identity.nsec,
    peerNpub,
    text,
    sendPowBits
  )
  const message: NostrChatMessage = {
    content: text,
    created_at: event.created_at ?? nowInSeconds(),
    direction: 'out',
    id: event.id ?? `pending-${Date.now()}`,
    identityNpub: identity.npub,
    peerPubkey,
    protocol: 'nip04',
    read: true,
    sessionId: NOSTR_CHAT_DEFAULT_SESSION_ID,
    status: 'pending'
  }
  ingestChatMessage(message)
  if (replacesId) {
    // Only once its replacement is stored, so the text is never lost.
    deleteChatMessages(identity.npub, [replacesId])
  }
  flushChatMessages()

  try {
    await api.publishEvent(event)
    updateChatMessageStatus(identity.npub, message.id, 'sent')
  } catch (error) {
    updateChatMessageStatus(identity.npub, message.id, 'failed')
    throw error
  }
  return {
    hasPow: meetsPowTarget({ id: event.id, tags: event.tags }, sendPowBits)
  }
}

/**
 * The rumor of a stored message of ours. The row keeps no tags, so they are
 * built again and trusted only when they give the stored id. A message sent
 * with extra tags (a signing answer, a lent signer) never matches, and
 * sending its text alone would not do what the original did.
 */
function rebuildNip17Rumor(message: NostrChatMessage): NostrRumor | null {
  const pubkey = getPubKeyHexFromNpub(message.identityNpub)
  if (pubkey === null) {
    return null
  }
  const { content, created_at, id, peerPubkey, replyToId, sessionId } = message
  const title = getChatSession(
    message.identityNpub,
    peerPubkey,
    sessionId
  )?.title
  const candidates = [undefined, title].map((subject) =>
    restoreRumor(
      {
        content,
        created_at,
        kind: NOSTR_CHAT_RUMOR_KIND,
        pubkey,
        tags: buildNip17RumorTags(
          peerPubkey,
          buildNip17ChatTags({ replyToId, sessionId }, subject)
        )
      },
      id
    )
  )
  return candidates.find((rumor) => rumor !== null) ?? null
}

function canResendChatMessage(message: NostrChatMessage): boolean {
  if (message.direction !== 'out' || message.status !== 'failed') {
    return false
  }
  return message.protocol === 'nip04' || rebuildNip17Rumor(message) !== null
}

/**
 * NIP-17 publishes the same rumor again: replies keep pointing at it, and a
 * peer that got the first copy after all doesn't see it twice. A kind 4 event
 * is not stored, so NIP-04 needs a new one.
 */
async function republishChatMessage(
  api: NostrAPI,
  identity: ChatIdentity,
  message: NostrChatMessage
): Promise<ChatSendResult> {
  const peerNpub = safeNpubEncode(message.peerPubkey)
  if (message.protocol === 'nip04') {
    return await sendNip04Chat(api, identity, peerNpub, message.content, {
      replacesId: message.id
    })
  }
  const rumor = rebuildNip17Rumor(message)
  if (!rumor) {
    throw new Error('Message cannot be rebuilt')
  }
  const delivery = resolveNip17Delivery(identity, peerNpub)
  return await deliverNip17Chat(api, identity, delivery, rumor)
}

/** Sends a failed message again. Null when there is nothing to resend. */
async function resendChatMessage(
  api: NostrAPI,
  identity: ChatIdentity,
  messageId: string
): Promise<ChatSendResult | null> {
  const message = getChatMessage(identity.npub, messageId)
  if (!message || !canResendChatMessage(message)) {
    return null
  }
  // Pending from here on: the thread shows it, a second resend is refused,
  // and if the app is killed the next start marks it failed again.
  updateChatMessageStatus(identity.npub, message.id, 'pending')
  invalidateChatQueries(identity.npub)
  try {
    return await republishChatMessage(api, identity, message)
  } catch (error) {
    updateChatMessageStatus(identity.npub, message.id, 'failed')
    throw error
  } finally {
    invalidateChatQueries(identity.npub)
  }
}

function getChatMessageAuthor(
  message: NostrChatMessage,
  ownHex: string | null
): string | null {
  return message.direction === 'out' ? ownHex : message.peerPubkey
}

/** Removes messages locally and remembers them so a relay replay can't restore them. */
function forgetChatMessages(
  identityNpub: string,
  tombstones: { author: string; messageId: string }[]
): void {
  if (tombstones.length === 0) {
    return
  }
  const scope = chatScope(identityNpub)
  const ids = tombstones.map((tombstone) => tombstone.messageId)
  tombstoneMessages(scope, tombstones, nowInSeconds())
  deleteChatMessages(identityNpub, ids)
  deleteMessageWraps(scope, ids)
  invalidateChatQueries(identityNpub)
}

function deleteChatMessageForMe(identityNpub: string, messageId: string): void {
  const message = getChatMessage(identityNpub, messageId)
  const author = message
    ? getChatMessageAuthor(message, getPubKeyHexFromNpub(identityNpub))
    : null
  if (!message || author === null) {
    return
  }
  forgetChatMessages(identityNpub, [{ author, messageId }])
}

async function publishOrThrow(
  api: NostrAPI,
  identity: ChatIdentity,
  delivery: Nip17Delivery,
  rumor: NostrRumor
): Promise<void> {
  const outcome = await publishNip17Rumor(api, identity, delivery, rumor)
  if (!outcome.ok) {
    throw outcome.error instanceof Error
      ? outcome.error
      : new NostrPublishError([])
  }
}

type SentMessageWrap = NostrMessageWrap & { messageId: string }

/**
 * Read these before publishing a deletion: our own copy of it can come back
 * while it is still being sent, and clears the stored wraps.
 */
function listSentMessageWraps(
  identityNpub: string,
  messageIds: string[]
): SentMessageWrap[] {
  const scope = chatScope(identityNpub)
  return messageIds.flatMap((messageId) =>
    getMessageWraps(scope, messageId).map((wrap) => ({ ...wrap, messageId }))
  )
}

/** NIP-09 for the gift wraps we published, signed by each wrap's own key. */
async function requestChatWrapDeletion(
  api: NostrAPI,
  delivery: Nip17Delivery,
  wraps: SentMessageWrap[]
): Promise<void> {
  await Promise.allSettled(
    wraps.map(({ messageId, recipientPubkey, wrapId }) =>
      publishWithOutcome(
        api,
        toNdkEvent(
          createDerivedWrapDeletion(
            delivery.senderSecretKey,
            messageId,
            recipientPubkey,
            [wrapId]
          )
        )
      )
    )
  )
}

/**
 * Asks the peer (and our other devices) to drop one of our messages, then
 * asks relays to drop the wraps and deletes it here. NIP-04 events are signed
 * by the identity, so a plain NIP-09 request covers them.
 */
async function deleteChatMessageForEveryone(
  api: NostrAPI,
  identity: ChatIdentity,
  peerNpub: string,
  messageId: string
): Promise<void> {
  const message = getChatMessage(identity.npub, messageId)
  const ownHex = getPubKeyHexFromNpub(identity.npub)
  if (!message || message.direction !== 'out' || ownHex === null) {
    return
  }
  if (message.protocol === 'nip04') {
    await api.requestDeletion([messageId], identity.nsec)
    forgetChatMessages(identity.npub, [{ author: ownHex, messageId }])
    return
  }
  const delivery = resolveNip17Delivery(identity, peerNpub)
  const rumor = createNip17Rumor(
    delivery,
    nostrKinds.EventDeletion,
    '',
    buildMessageDeletionTags([messageId])
  )
  const wraps = listSentMessageWraps(identity.npub, [messageId])
  await publishOrThrow(api, identity, delivery, rumor)
  await requestChatWrapDeletion(api, delivery, wraps)
  forgetChatMessages(identity.npub, [{ author: ownHex, messageId }])
}

/**
 * Asks the peer and our other devices to drop a session and every message we
 * sent in it, with one gift-wrapped kind 5 carrying the `session` tag, then
 * asks relays to drop our wraps. An agent (e.g. pi) uses the session tag to
 * delete its session and request relay deletion for its own wraps.
 */
async function deleteChatSessionForEveryone(
  api: NostrAPI,
  identity: ChatIdentity,
  peerNpub: string,
  sessionId: string
): Promise<void> {
  const ownHex = getPubKeyHexFromNpub(identity.npub)
  const delivery = resolveNip17Delivery(identity, peerNpub)
  const messageIds = listOwnChatSessionMessageIds(
    identity.npub,
    delivery.peerPubkey,
    sessionId
  )
  const tags = buildSessionDeletionTags(sessionId, messageIds)
  if (ownHex === null || tags.length === 0) {
    return
  }
  const rumor = createNip17Rumor(delivery, nostrKinds.EventDeletion, '', tags)
  const wraps = listSentMessageWraps(identity.npub, messageIds)
  await publishOrThrow(api, identity, delivery, rumor)
  await requestChatWrapDeletion(api, delivery, wraps)
  if (messageIds.length > 0) {
    forgetChatMessages(
      identity.npub,
      messageIds.map((messageId) => ({ author: ownHex, messageId }))
    )
  }
}

/**
 * NIP-25 reaction to a NIP-17 message: a kind 7 rumor sealed for the peer and
 * our own devices, as private as the message itself. Shown right away and
 * dropped again if no relay takes it. Only a delivered message takes one:
 * the peer can't attach a reaction to a message they never got.
 *
 * The same emoji sent twice within a second is the same rumor; the attempt
 * that finds it already stored leaves publishing (and any rollback) to the
 * first one.
 */
async function sendChatReaction(
  api: NostrAPI,
  identity: ChatIdentity,
  peerNpub: string,
  messageId: string,
  emoji: string
): Promise<void> {
  const ownHex = getPubKeyHexFromNpub(identity.npub)
  const message = getChatMessage(identity.npub, messageId)
  if (
    ownHex === null ||
    !message ||
    message.protocol !== 'nip17' ||
    message.status !== 'sent'
  ) {
    return
  }
  const delivery = resolveNip17Delivery(identity, peerNpub)
  const rumor = createNip17Rumor(
    delivery,
    nostrKinds.Reaction,
    emoji,
    buildChatReactionTags(messageId)
  )
  const inserted = insertChatReaction({
    author: ownHex,
    created_at: rumor.created_at,
    emoji,
    id: rumor.id,
    identityNpub: identity.npub,
    messageId
  })
  if (!inserted) {
    return
  }
  invalidateChatQueries(identity.npub)
  try {
    await publishOrThrow(api, identity, delivery, rumor)
  } catch (error) {
    deleteChatReactions(identity.npub, ownHex, [rumor.id])
    deleteMessageWraps(chatScope(identity.npub), [rumor.id])
    invalidateChatQueries(identity.npub)
    throw error
  }
}

/**
 * Takes back our reactions with one gift-wrapped kind 5 naming them. Once
 * it is out, they are tombstoned and dropped here before the best-effort
 * relay cleanup, so our own reaction copy arriving late can't restore them.
 */
async function removeChatReactions(
  api: NostrAPI,
  identity: ChatIdentity,
  peerNpub: string,
  reactionIds: string[]
): Promise<void> {
  const ownHex = getPubKeyHexFromNpub(identity.npub)
  if (ownHex === null || reactionIds.length === 0) {
    return
  }
  const scope = chatScope(identity.npub)
  const delivery = resolveNip17Delivery(identity, peerNpub)
  const rumor = createNip17Rumor(
    delivery,
    nostrKinds.EventDeletion,
    '',
    buildChatReactionDeletionTags(reactionIds)
  )
  const wraps = listSentMessageWraps(identity.npub, reactionIds)
  await publishOrThrow(api, identity, delivery, rumor)
  tombstoneMessages(
    scope,
    reactionIds.map((messageId) => ({ author: ownHex, messageId })),
    nowInSeconds()
  )
  deleteChatReactions(identity.npub, ownHex, reactionIds)
  invalidateChatQueries(identity.npub)
  await requestChatWrapDeletion(api, delivery, wraps)
  deleteMessageWraps(scope, reactionIds)
}

/**
 * Live subscription window. With history stored, it only catches up from the
 * newest relay-confirmed message (NIP-59 backdates wraps by up to two days,
 * so kind 1059 reaches back by that jitter). A first open fetches a bounded
 * recent window instead of the full history.
 */
function getChatLiveWindow(
  identityNpub: string,
  protocol: NostrChatProtocol
): NostrSubscriptionWindow {
  const newest = getNewestSentChatMessageCreatedAt(identityNpub, protocol)
  if (newest === null) {
    return { limit: NOSTR_CHAT_INITIAL_HISTORY_LIMIT }
  }
  const overlap =
    protocol === 'nip17'
      ? NOSTR_GIFT_WRAP_TIMESTAMP_JITTER_SEC
      : NOSTR_CHAT_KIND4_CLOCK_SKEW_SEC
  return {
    limit: NOSTR_CHAT_CATCH_UP_LIMIT,
    since: Math.max(0, newest - overlap)
  }
}

function getChatPeerFromRumor(
  rumor: Pick<Nip17ChatRumor, 'pubkey' | 'tags'>,
  ownHex: string | null
): string | null {
  // Self copies (NIP-17 wraps to sender) carry the peer in the rumor's p
  // tag; everyone else's wraps are incoming from the rumor author.
  const peer =
    rumor.pubkey === ownHex ? getNostrTagValue(rumor.tags, 'p') : rumor.pubkey
  return peer !== undefined && NOSTR_HEX_PUBKEY_RE.test(peer) ? peer : null
}

function isInboundAllowed(
  identityNpub: string,
  ownHex: string | null,
  senderHex: string,
  pow: number
): boolean {
  const isOwn = senderHex === ownHex
  const { minInboundPowBits, senderTrustByNpub } =
    useNostrChatSettingsStore.getState()
  if (isOwn || minInboundPowBits <= 0) {
    return true
  }
  const senderTrust = senderTrustByNpub[identityNpub]?.[senderHex]
  // A dropped message is never decrypted again, so a follow list that has
  // not loaded yet must not drop the messages of people we follow.
  const followed = getNostrFollowCache(identityNpub)
  return isInboundMessageAllowed({
    hasConversation: hasOutgoingChatMessage(identityNpub, senderHex),
    isFollowed: followed === null || followed.includes(senderHex),
    isOwn,
    minPowBits: minInboundPowBits,
    pow,
    senderTrust
  })
}

function isTombstoned(
  identityNpub: string,
  messageId: string,
  author: string
): boolean {
  return (
    getTombstoneAuthors(chatScope(identityNpub), [messageId]).get(messageId) ===
    author
  )
}

/**
 * Only the author of a message can delete it: each target is dropped when
 * the requester wrote it, and remembered as deleted by the requester so a
 * message arriving after its deletion request is dropped too.
 */
function applyChatDeletionRumor(
  identityNpub: string,
  ownHex: string | null,
  rumor: Nip17DeletionRumor
): void {
  const targetIds = getDeletionTargetIds(rumor.tags)
  // A kind 5 can also name reactions; deleteChatReactions only drops the requester's own.
  deleteChatReactions(identityNpub, rumor.pubkey, targetIds)
  const owned = targetIds.filter((messageId) => {
    const message = getChatMessage(identityNpub, messageId)
    return !message || getChatMessageAuthor(message, ownHex) === rumor.pubkey
  })
  forgetChatMessages(
    identityNpub,
    owned.map((messageId) => ({ author: rumor.pubkey, messageId }))
  )
  if (rumor.pubkey !== ownHex) {
    return
  }
  const sessionId = getSessionId(rumor.tags)
  const peerPubkey = getChatPeerFromRumor(rumor, ownHex)
  if (sessionId !== null && isChatSessionId(sessionId) && peerPubkey !== null) {
    revokeLentSigners({ identityNpub, peerPubkey, sessionId })
    deleteChatSession({ identityNpub, peerPubkey, sessionId })
    invalidateChatQueries(identityNpub)
  }
}

/**
 * A reaction counts only on a stored message of this conversation: from the
 * peer or our own copy, never a stranger. That also keeps it out of the
 * proof-of-work filter, which is about unsolicited messages.
 *
 * Returns false when the target message isn't stored yet: wraps arrive in
 * random order, so the reaction is held until the message comes in. For the
 * same reason a reaction can arrive after the kind 5 that took it back, which
 * left a tombstone for it.
 */
function applyChatReactionRumor(
  identityNpub: string,
  ownHex: string | null,
  rumor: Nip17ReactionRumor,
  wrapCreatedAt: number
): boolean {
  const emoji = parseReactionEmoji(rumor.content)
  const messageId = getReactionTargetId(rumor.tags)
  if (
    emoji === null ||
    messageId === null ||
    isTombstoned(identityNpub, rumor.id, rumor.pubkey)
  ) {
    return true
  }
  const message = getChatMessage(identityNpub, messageId)
  if (!message) {
    return false
  }
  const fromConversation =
    rumor.pubkey === ownHex || rumor.pubkey === message.peerPubkey
  if (message.protocol !== 'nip17' || !fromConversation) {
    return true
  }
  const inserted = insertChatReaction({
    author: rumor.pubkey,
    created_at: rumor.created_at ?? wrapCreatedAt,
    emoji,
    id: rumor.id,
    identityNpub,
    messageId
  })
  if (inserted) {
    invalidateChatQueries(identityNpub)
  }
  return true
}

type HeldChatReaction = { targetId: string; wrap: NostrChatGiftWrap }

/**
 * Reaction wraps that arrived before their target message, per identity.
 * A history page moves its cursor past them, so no later page reads them
 * again. They stay unprocessed, so a fetch that covers them again still can.
 */
const heldChatReactions = new Map<string, HeldChatReaction[]>()

function holdChatReaction(
  identityNpub: string,
  targetId: string | null,
  wrap: NostrChatGiftWrap
): void {
  const held = heldChatReactions.get(identityNpub) ?? []
  if (targetId === null || held.some((item) => item.wrap.id === wrap.id)) {
    return
  }
  heldChatReactions.set(
    identityNpub,
    [...held, { targetId, wrap }].slice(-NOSTR_CHAT_HELD_REACTIONS_MAX)
  )
}

/** Applies the held reactions to a message that was just stored. */
function applyHeldChatReactions(
  identityNpub: string,
  ownHex: string | null,
  messageId: string
): void {
  const held = heldChatReactions.get(identityNpub) ?? []
  const due = held.filter((item) => item.targetId === messageId)
  if (due.length === 0) {
    return
  }
  heldChatReactions.set(
    identityNpub,
    held.filter((item) => item.targetId !== messageId)
  )
  const applied = due.filter(({ wrap }) =>
    ingestChatRumor(identityNpub, ownHex, wrap)
  )
  markNostrEventsProcessed(
    chatProcessedScope(identityNpub),
    applied.map(({ wrap }) => ({ createdAt: wrap.createdAt, id: wrap.id }))
  )
}

function extractChatRumorContent(rumor: Nip17ChatRumor): string | null {
  if (rumor.kind !== NOSTR_CHAT_FILE_RUMOR_KIND) {
    return rumor.content
  }
  const image = parseNip17ImageRumor(rumor.content, rumor.tags)
  return image ? serializeEncryptedChatImage(image) : null
}

/**
 * Only the peer's own document counts, and only for a session we already
 * have: a known session, or the default one with someone we wrote to. So a
 * stranger can't put a status line on a chat, and a peer can't fill the
 * table with documents for sessions that don't exist. A document that beats
 * its session's first message is dropped; the agent sends a new one after
 * every reply. One dated in the future is dropped too, or it would win
 * newest-wins over every real update.
 */
function applyChatSessionStateRumor(
  identityNpub: string,
  ownHex: string | null,
  rumor: Nip17SessionStateRumor
): void {
  const peerPubkey = rumor.pubkey
  if (
    peerPubkey === ownHex ||
    !NOSTR_HEX_PUBKEY_RE.test(peerPubkey) ||
    getNostrTagValue(rumor.tags, 'd') !== NOSTR_CHAT_STATE_D_TAG ||
    getNostrTagValue(rumor.tags, 'p') !== ownHex ||
    rumor.created_at > nowInSeconds() + NOSTR_CHAT_STATE_FUTURE_SKEW_SEC
  ) {
    return
  }
  const sessionId = getSessionId(rumor.tags) ?? NOSTR_CHAT_DEFAULT_SESSION_ID
  const known =
    sessionId === NOSTR_CHAT_DEFAULT_SESSION_ID
      ? hasOutgoingChatMessage(identityNpub, peerPubkey)
      : getChatSession(identityNpub, peerPubkey, sessionId) !== null
  const state = parseSessionStateContent(rumor.content)
  if (!known || !state) {
    return
  }
  const stored = upsertChatSessionState({
    author: peerPubkey,
    content: JSON.stringify(state),
    createdAt: rumor.created_at,
    identityNpub,
    peerPubkey,
    sessionId
  })
  if (stored) {
    invalidateChatQueries(identityNpub)
  }
}

/**
 * Other gift wraps (account label sync etc.) are not chat and are ignored.
 * Returns false for a message the inbound filter held back.
 */
function ingestChatRumor(
  identityNpub: string,
  ownHex: string | null,
  wrap: NostrChatGiftWrap
): boolean {
  const deletion = Nip17DeletionRumorSchema.safeParse(wrap.rumor)
  if (deletion.success) {
    applyChatDeletionRumor(identityNpub, ownHex, deletion.data)
    return true
  }
  const sessionState = Nip17SessionStateRumorSchema.safeParse(wrap.rumor)
  if (sessionState.success) {
    applyChatSessionStateRumor(identityNpub, ownHex, sessionState.data)
    return true
  }
  const reaction = Nip17ReactionRumorSchema.safeParse(wrap.rumor)
  if (reaction.success) {
    const applied = applyChatReactionRumor(
      identityNpub,
      ownHex,
      reaction.data,
      wrap.createdAt
    )
    if (!applied) {
      holdChatReaction(
        identityNpub,
        getReactionTargetId(reaction.data.tags),
        wrap
      )
    }
    return applied
  }
  const parsedRumor = Nip17ChatRumorSchema.safeParse(wrap.rumor)
  if (!parsedRumor.success) {
    return true
  }
  const rumor = parsedRumor.data
  const content = extractChatRumorContent(rumor)
  if (content === null) {
    return true
  }
  const peerPubkey = getChatPeerFromRumor(rumor, ownHex)
  if (
    peerPubkey === null ||
    isTombstoned(identityNpub, rumor.id, rumor.pubkey)
  ) {
    return true
  }
  if (!isInboundAllowed(identityNpub, ownHex, rumor.pubkey, wrap.pow)) {
    return false
  }
  const isSelfCopy = rumor.pubkey === ownHex
  const createdAt = rumor.created_at ?? wrap.createdAt
  const replyToId = getReplyToId(rumor.tags)
  const sessionId = resolveChatSessionId(
    getSessionId(rumor.tags),
    replyToId
      ? getChatReplyParentSessionId(identityNpub, peerPubkey, replyToId)
      : null
  )
  if (
    !admitChatSession({
      createdAt,
      identityNpub,
      peerPubkey,
      sessionId,
      title: getSubject(rumor.tags)
    })
  ) {
    return true
  }
  ingestChatMessage({
    ...(isSelfCopy ? {} : parseAgentReplyTags(rumor.tags)),
    content,
    created_at: createdAt,
    direction: isSelfCopy ? 'out' : 'in',
    id: rumor.id,
    identityNpub,
    peerPubkey,
    protocol: 'nip17',
    read: isSelfCopy,
    replyToId,
    sessionId,
    status: 'sent'
  })
  if (!isSelfCopy && ownHex !== null) {
    queueChatSignRequests(rumor.content, rumor.tags, {
      identityNpub,
      messageId: rumor.id,
      ownPubkey: ownHex,
      peerPubkey,
      receivedAt: nowInSeconds(),
      requestedAt: createdAt,
      sessionId
    })
  }
  applyHeldChatReactions(identityNpub, ownHex, rumor.id)
  return true
}

/**
 * A message's own session tag wins, even a malformed one (which reads as the
 * default session). Without a tag, a reply joins its parent's session, so a
 * peer whose client drops the tag (an agent bridge without session support)
 * still answers in the right thread. Otherwise it is the default session.
 */
function resolveChatSessionId(
  taggedSessionId: string | null,
  parentSessionId: string | null
): string {
  if (taggedSessionId !== null) {
    return taggedSessionId
  }
  return parentSessionId ?? NOSTR_CHAT_DEFAULT_SESSION_ID
}

type ChatSessionAdmission = {
  createdAt: number
  identityNpub: string
  peerPubkey: string
  sessionId: string
  title?: string
}

/**
 * Records a session the first time a message names it. A peer can mint
 * session ids at will, so past the per-peer cap a new one is refused and its
 * message dropped; known sessions and the default one always pass. Wraps
 * arrive out of order, so the subject may come after the session exists: it
 * still names it unless it has a title or the user set one.
 */
function admitChatSession({
  createdAt,
  identityNpub,
  peerPubkey,
  sessionId,
  title
}: ChatSessionAdmission): boolean {
  if (sessionId === NOSTR_CHAT_DEFAULT_SESSION_ID) {
    return true
  }
  if (getChatSession(identityNpub, peerPubkey, sessionId) !== null) {
    if (title) {
      adoptChatSessionSubject({ identityNpub, peerPubkey, sessionId }, title)
    }
    return true
  }
  if (
    countChatSessions(identityNpub, peerPubkey) >=
    NOSTR_CHAT_SESSIONS_PER_PEER_MAX
  ) {
    return false
  }
  insertChatSession({
    archived: false,
    createdAt,
    identityNpub,
    peerPubkey,
    sessionId,
    title
  })
  return true
}

function ingestKind4ChatEvent(
  identityNpub: string,
  event: NostrKind4ChatEvent
): void {
  const ownHex = getPubKeyHexFromNpub(identityNpub)
  const author = event.direction === 'out' ? ownHex : event.peerPubkey
  if (
    author === null ||
    isTombstoned(identityNpub, event.id, author) ||
    !isInboundAllowed(identityNpub, ownHex, author, event.pow)
  ) {
    return
  }
  ingestChatMessage({
    content: event.content,
    created_at: event.createdAt,
    direction: event.direction,
    id: event.id,
    identityNpub,
    peerPubkey: event.peerPubkey,
    protocol: 'nip04',
    read: event.direction === 'out',
    sessionId: NOSTR_CHAT_DEFAULT_SESSION_ID,
    status: 'sent'
  })
}

type ChatEventObserver = (event: NostrChatEventRef) => void

/**
 * Gift wraps are decrypted once per identity: the wrap id is recorded after
 * its rumor is stored (or found not to be a chat message, or undecryptable),
 * and checked before any later decryption.
 */
async function subscribeToChatGiftWraps(
  api: NostrAPI,
  identity: ChatIdentity,
  window: NostrSubscriptionWindow,
  observe?: ChatEventObserver
): Promise<void> {
  const scope = chatProcessedScope(identity.npub)
  const ownHex = getPubKeyHexFromNpub(identity.npub)
  await api.subscribeToChatGiftWraps(
    identity.nsec,
    identity.npub,
    {
      onWrap: (wrap) => {
        // Wraps arrive in random order (NIP-17 backdates them), so a held
        // back message may come before our own copy that opens the
        // conversation. Left unprocessed, a later fetch reads it again.
        if (!ingestChatRumor(identity.npub, ownHex, wrap)) {
          return
        }
        markNostrEventsProcessed(scope, [
          { createdAt: wrap.createdAt, id: wrap.id }
        ])
      },
      shouldUnwrap: (wrap) => {
        observe?.(wrap)
        return !isNostrEventProcessed(scope, wrap.id)
      }
    },
    window
  )
}

async function subscribeToKind4Chat(
  api: NostrAPI,
  identity: ChatIdentity,
  window: NostrSubscriptionWindow,
  observe?: ChatEventObserver
): Promise<void> {
  await api.subscribeToKind4(
    identity.nsec,
    identity.npub,
    (event) => {
      ingestKind4ChatEvent(identity.npub, event)
    },
    {
      ...window,
      shouldDecrypt: (event) => {
        observe?.(event)
        return !hasChatMessage(identity.npub, event.id)
      }
    }
  )
}

/** Opens both live DM subscriptions for an identity. Throws when relays fail. */
async function subscribeToIdentityChat(
  api: NostrAPI,
  identity: ChatIdentity
): Promise<void> {
  await Promise.all([
    subscribeToChatGiftWraps(
      api,
      identity,
      getChatLiveWindow(identity.npub, 'nip17')
    ),
    subscribeToKind4Chat(
      api,
      identity,
      getChatLiveWindow(identity.npub, 'nip04')
    )
  ])
}

type ChatHistoryCursor = { exhausted: boolean; until: number | null }

type ChatPipeline = {
  api: NostrAPI
  generation: number
  history: Record<NostrChatProtocol, ChatHistoryCursor>
  identity: ChatIdentity
  refs: number
  relays: string[]
  unregisterLifecycle: () => void
}

type ChatPipelineLease = {
  ready: Promise<void>
  release: () => void
}

const IDLE_CHAT_PIPELINE_STATUS: NostrChatPipelineStatus = { state: 'idle' }
const CONNECTING_CHAT_PIPELINE_STATUS: NostrChatPipelineStatus = {
  state: 'connecting'
}
const LIVE_CHAT_PIPELINE_STATUS: NostrChatPipelineStatus = { state: 'live' }

/**
 * Singleton chat pipeline. Only one identity holds live subscriptions at a
 * time — acquiring a different identity tears the previous one down first.
 */
const activeChatPipeline: { current: ChatPipeline | null } = { current: null }
const chatPipelineStatusByNpub = new Map<string, NostrChatPipelineStatus>()
const chatPipelineStatusListeners = new Set<() => void>()

/** kind 10050 announcements are once per app session per identity. */
const announcedDmInboxFor = new Set<string>()

function setChatPipelineStatus(
  npub: string,
  status: NostrChatPipelineStatus
): void {
  if (chatPipelineStatusByNpub.get(npub) === status) {
    return
  }
  chatPipelineStatusByNpub.set(npub, status)
  for (const listener of chatPipelineStatusListeners) {
    listener()
  }
}

/** Stable per state, as useSyncExternalStore requires. */
function getChatPipelineStatus(npub: string): NostrChatPipelineStatus {
  return chatPipelineStatusByNpub.get(npub) ?? IDLE_CHAT_PIPELINE_STATUS
}

function subscribeChatPipelineStatus(listener: () => void): () => void {
  chatPipelineStatusListeners.add(listener)
  return () => {
    chatPipelineStatusListeners.delete(listener)
  }
}

function isActivePipeline(pipeline: ChatPipeline): boolean {
  return activeChatPipeline.current === pipeline
}

/**
 * The warm pipeline API for the identity, if a screen holds it and it did
 * not fail. Reusing its relay connections avoids reconnecting per send.
 */
function getChatPipelineApi(npub: string): NostrAPI | null {
  const pipeline = activeChatPipeline.current
  if (!pipeline || pipeline.identity.npub !== npub) {
    return null
  }
  return getChatPipelineStatus(npub).state === 'error' ? null : pipeline.api
}

async function announceDmInboxRelays(pipeline: ChatPipeline): Promise<void> {
  const { identity } = pipeline
  if (announcedDmInboxFor.has(identity.npub)) {
    return
  }
  announcedDmInboxFor.add(identity.npub)
  try {
    // Senders route wraps to the relays we read from.
    await pipeline.api.publishDmInboxRelayList(identity.nsec, pipeline.relays)
  } catch {
    // Retried on the next start; reading works without the announcement.
    announcedDmInboxFor.delete(identity.npub)
  }
}

/**
 * (Re)opens the live subscriptions on a fresh API instance. A newer start,
 * a pause or a close bumps the generation, so a slow superseded start closes
 * only its own subscriptions.
 */
// Identities whose interrupted sends were already settled in this process;
// later pipeline restarts must not fail a send that is running right now.
const identitiesWithSettledSends = new Set<string>()

function settleInterruptedSendsOnce(identityNpub: string) {
  if (identitiesWithSettledSends.has(identityNpub)) {
    return
  }
  identitiesWithSettledSends.add(identityNpub)
  failInterruptedChatSends(identityNpub)
}

async function startChatPipeline(pipeline: ChatPipeline): Promise<void> {
  settleInterruptedSendsOnce(pipeline.identity.npub)
  settleChatSignRequests(pipeline.identity.npub, nowInSeconds())
  pipeline.generation += 1
  const { generation } = pipeline
  pipeline.api.closeAllSubscriptions()
  const api = new NostrAPI(pipeline.relays)
  pipeline.api = api
  setChatPipelineStatus(pipeline.identity.npub, CONNECTING_CHAT_PIPELINE_STATUS)

  const failure = await subscribeToIdentityChat(api, pipeline.identity).then(
    () => null,
    (error: unknown) => ({ error })
  )
  if (!isActivePipeline(pipeline) || pipeline.generation !== generation) {
    api.closeAllSubscriptions()
    return
  }
  if (failure) {
    api.closeAllSubscriptions()
    setChatPipelineStatus(pipeline.identity.npub, {
      errorCode: getNostrErrorCode(failure.error),
      state: 'error'
    })
    return
  }
  setChatPipelineStatus(pipeline.identity.npub, LIVE_CHAT_PIPELINE_STATUS)
  await announceDmInboxRelays(pipeline)
}

function pauseChatPipeline(pipeline: ChatPipeline): void {
  if (!isActivePipeline(pipeline)) {
    return
  }
  pipeline.generation += 1
  pipeline.api.closeAllSubscriptions()
}

function closeChatPipeline(pipeline: ChatPipeline): void {
  pipeline.generation += 1
  pipeline.api.closeAllSubscriptions()
  pipeline.unregisterLifecycle()
  if (isActivePipeline(pipeline)) {
    activeChatPipeline.current = null
  }
  setChatPipelineStatus(pipeline.identity.npub, IDLE_CHAT_PIPELINE_STATUS)
}

/** Tears down the active pipeline regardless of holders (logout, wipe, tests). */
function closeActiveChatPipeline(): void {
  heldChatReactions.clear()
  if (activeChatPipeline.current) {
    closeChatPipeline(activeChatPipeline.current)
  }
}

function createChatPipeline(identity: ChatIdentity): ChatPipeline {
  const relays = getNostrContactsRelays(identity.relays)
  const pipeline: ChatPipeline = {
    api: new NostrAPI(relays),
    generation: 0,
    history: {
      nip04: { exhausted: false, until: null },
      nip17: { exhausted: false, until: null }
    },
    identity,
    refs: 0,
    relays,
    unregisterLifecycle: () => undefined
  }
  // Background closes the live REQs; foreground catches up from the newest
  // stored message instead of replaying history.
  pipeline.unregisterLifecycle = registerNostrLifecycleHandler({
    onActive: () => {
      if (isActivePipeline(pipeline)) {
        void startChatPipeline(pipeline)
      }
    },
    onBackground: () => {
      pauseChatPipeline(pipeline)
    },
    onRelayReconnect: (ndk) => {
      if (
        isActivePipeline(pipeline) &&
        findNdkForRelays(pipeline.relays) === ndk
      ) {
        void startChatPipeline(pipeline)
      }
    }
  })
  return pipeline
}

function getOrCreateChatPipeline(identity: ChatIdentity): ChatPipeline {
  const { current } = activeChatPipeline
  if (current && current.identity.npub === identity.npub) {
    return current
  }
  if (current) {
    closeChatPipeline(current)
  }
  const pipeline = createChatPipeline(identity)
  activeChatPipeline.current = pipeline
  return pipeline
}

/**
 * Holds the identity's chat pipeline until the returned lease is released.
 * Release is idempotent and bound to the pipeline it acquired, so a screen
 * that loses focus mid-acquire can never release another screen's hold.
 * Acquiring a pipeline that failed retries it.
 */
function acquireChatPipeline(identity: ChatIdentity): ChatPipelineLease {
  const pipeline = getOrCreateChatPipeline(identity)
  pipeline.refs += 1
  const { state } = getChatPipelineStatus(identity.npub)
  const ready =
    pipeline.refs === 1 || state === 'error'
      ? startChatPipeline(pipeline)
      : Promise.resolve()
  const lease = { released: false }

  function release(): void {
    if (lease.released) {
      return
    }
    lease.released = true
    if (!isActivePipeline(pipeline)) {
      return
    }
    pipeline.refs -= 1
    if (pipeline.refs <= 0) {
      closeChatPipeline(pipeline)
    }
  }

  return { ready, release }
}

/** Retries the identity's held pipeline, e.g. from a "relays failed" banner. */
async function restartChatPipeline(npub: string): Promise<void> {
  const pipeline = activeChatPipeline.current
  if (!pipeline || pipeline.identity.npub !== npub) {
    return
  }
  await startChatPipeline(pipeline)
}

/**
 * One `until` page of older history. `complete` is true only after EOSE.
 * A timeout with no events is not "no more history".
 */
type ChatHistoryPage = {
  complete: boolean
  oldest: number | null
}

async function fetchChatHistoryPage(
  api: NostrAPI,
  identity: ChatIdentity,
  protocol: NostrChatProtocol,
  until: number
): Promise<ChatHistoryPage> {
  const seen: { oldest: number | null } = { oldest: null }
  function observe({ createdAt }: NostrChatEventRef): void {
    seen.oldest =
      seen.oldest === null ? createdAt : Math.min(seen.oldest, createdAt)
  }
  const subscribe =
    protocol === 'nip17' ? subscribeToChatGiftWraps : subscribeToKind4Chat
  const pageWindow: NostrSubscriptionWindow = {
    closeOnEose: true,
    limit: NOSTR_CHAT_HISTORY_PAGE_LIMIT,
    until
  }
  const page = { eose: false }
  const timer: { current?: ReturnType<typeof setTimeout> } = {}
  const answered = new Promise<void>((resolve) => {
    pageWindow.onEose = () => {
      page.eose = true
      resolve()
    }
    timer.current = setTimeout(resolve, NOSTR_DEFAULT_FETCH_TIMEOUT_MS)
  })

  try {
    await subscribe(api, identity, pageWindow, observe)
    await answered
  } finally {
    clearTimeout(timer.current)
  }
  return { complete: page.eose, oldest: seen.oldest }
}

/**
 * Pages older relay history through the held pipeline. NIP-59 wraps are
 * never newer than their rumor, so the oldest stored message is a safe
 * first `until` for both protocols.
 */
async function loadOlderChatHistory(
  identityNpub: string,
  protocol: NostrChatProtocol
): Promise<{ exhausted: boolean }> {
  const pipeline = activeChatPipeline.current
  if (!pipeline || pipeline.identity.npub !== identityNpub) {
    return { exhausted: false }
  }
  const cursor = pipeline.history[protocol]
  if (cursor.exhausted) {
    return { exhausted: true }
  }
  const until =
    cursor.until ??
    getOldestChatMessageCreatedAt(identityNpub, protocol) ??
    nowInSeconds()
  const { complete, oldest } = await fetchChatHistoryPage(
    pipeline.api,
    pipeline.identity,
    protocol,
    until
  )
  if (!complete) {
    return { exhausted: false }
  }
  cursor.exhausted = oldest === null
  cursor.until = oldest === null ? until : oldest - 1
  return { exhausted: cursor.exhausted }
}

function listChatConversationItems(
  identityNpub: string,
  protocol: NostrChatProtocol
): NostrChatConversationItem[] {
  return listChatConversations(identityNpub, protocol).map((conversation) => ({
    ...conversation,
    lastMessagePreview: isEncryptedChatImageContent(
      conversation.lastMessagePreview
    )
      ? t('nostrIdentity.chat.imagePreview')
      : conversation.lastMessagePreview,
    peerNpub: safeNpubEncode(conversation.peerPubkey)
  }))
}

type ChatThreadAuthors = { ownHex: string; ownNpub: string; peerNpub: string }

/** Adapts a stored chat message to the NostrDM shape the shared card expects. */
function toChatThreadItem(
  message: NostrChatMessage,
  authors: ChatThreadAuthors,
  reactions: NostrChatReaction[] = []
): NostrChatThreadItem {
  const isOut = message.direction === 'out'
  const dm: NostrDM = {
    author: isOut ? authors.ownNpub : authors.peerNpub,
    content: {
      created_at: message.created_at,
      description: message.content,
      pubkey: isOut ? authors.ownHex : message.peerPubkey
    },
    created_at: message.created_at,
    description: message.content,
    event: '',
    id: message.id,
    label: 0,
    pending: message.status === 'pending',
    read: message.read,
    replyToId: message.replyToId
  }
  const agent =
    !isOut && (message.agentCost || message.agentModel)
      ? { agentCost: message.agentCost, agentModel: message.agentModel }
      : undefined
  return {
    ...(agent ? { agent } : {}),
    ...(canResendChatMessage(message) ? { canResend: true } : {}),
    dm,
    failed: message.status === 'failed',
    reactions
  }
}

/** The peer has this message: it is neither still sending nor failed. */
function isChatThreadItemDelivered(item: NostrChatThreadItem): boolean {
  return !item.failed && !item.dm.pending
}

function getChatThreadAuthors(
  identityNpub: string,
  peerPubkey: string
): ChatThreadAuthors {
  return {
    ownHex: getPubKeyHexFromNpub(identityNpub) ?? '',
    ownNpub: identityNpub,
    peerNpub: safeNpubEncode(peerPubkey)
  }
}

type ChatMessageDetail = {
  item: NostrChatThreadItem
  message: NostrChatMessage
  parent: NostrChatThreadItem | null
  replies: NostrChatThreadItem[]
  wrapCount: number
}

/** One message with its reply parent and direct replies, for the detail page. */
function loadChatMessageDetail(
  identityNpub: string,
  messageId: string
): ChatMessageDetail | null {
  const message = getChatMessage(identityNpub, messageId)
  if (!message) {
    return null
  }
  const authors = getChatThreadAuthors(identityNpub, message.peerPubkey)
  const parent = getChatReplyParent(message)
  return {
    item: toChatThreadItem(message, authors),
    message,
    parent: parent ? toChatThreadItem(parent, authors) : null,
    replies: listChatReplies(message).map((reply) =>
      toChatThreadItem(reply, authors)
    ),
    wrapCount: getMessageWraps(chatScope(identityNpub), messageId).length
  }
}

/**
 * Loads a thread for display and marks its incoming messages read, since
 * this only runs while the thread is on screen.
 */
function loadChatThreadItems(
  thread: NostrChatThreadRef,
  limit: number
): NostrChatThreadItem[] {
  if (markChatThreadRead(thread) > 0) {
    void queryClient.invalidateQueries({
      queryKey: nostrChatQueryKeys.conversations(
        thread.identityNpub,
        thread.protocol
      )
    })
  }
  const authors = getChatThreadAuthors(thread.identityNpub, thread.peerPubkey)
  const reactions = groupReactionsByMessage(
    listChatThreadReactions(thread, limit)
  )
  const messages = listChatThread(thread, limit)
  const signRequests = groupSignRequestsByMessage(
    listSignRequestsForMessages(
      thread.identityNpub,
      messages
        .filter((message) => message.direction === 'in')
        .map((message) => message.id)
    )
  )
  return messages.map((message) => ({
    ...toChatThreadItem(message, authors, reactions.get(message.id) ?? []),
    ...(signRequests.has(message.id)
      ? { signRequests: signRequests.get(message.id) }
      : {})
  }))
}

function groupSignRequestsByMessage(
  requests: NostrSignRequest[]
): Map<string, NostrSignRequest[]> {
  const grouped = new Map<string, NostrSignRequest[]>()
  for (const request of requests) {
    grouped.set(request.messageId, [
      ...(grouped.get(request.messageId) ?? []),
      request
    ])
  }
  return grouped
}

type ChatThreadAuthorProfile = { displayName?: string; picture?: string }

/** Display info for the thread card, keyed by npub: us and the peer. */
function buildChatThreadAuthors({
  ownDisplayName,
  ownNpub,
  peerNpub,
  peerProfile
}: {
  ownDisplayName?: string
  ownNpub: string
  peerNpub: string
  peerProfile?: ChatThreadAuthorProfile
}): Map<string, AuthorDisplayInfo> {
  return new Map([
    [
      ownNpub,
      {
        color: Colors.white,
        displayName: ownDisplayName,
        npubShort: formatNpub(ownNpub)
      }
    ],
    [
      peerNpub,
      {
        color: Colors.gray[500],
        displayName: peerProfile?.displayName,
        npubShort: formatNpub(peerNpub),
        picture: peerProfile?.picture
      }
    ]
  ])
}

function hasProfileDisplay(npub: string): boolean {
  const profile = useNostrStore.getState().profiles[npub]
  return (
    isNonEmptyString(profile?.displayName) || isNonEmptyString(profile?.picture)
  )
}

/**
 * Cache-first kind 0 load for DM peers into the shared nostr store: fresh
 * SQLite-cached profiles apply immediately and only the rest hit relays.
 * Throws when relays returned nothing so the query retries once.
 */
async function loadChatPeerProfiles(
  identityRelays: string[] | undefined,
  peerNpubs: string[]
): Promise<number> {
  const { setProfile } = useNostrStore.getState()
  const now = nowInSeconds()
  const relayHexes: string[] = []
  for (const npub of peerNpubs.filter((peer) => !hasProfileDisplay(peer))) {
    const hex = getPubKeyHexFromNpub(npub)
    const cached = hex !== null ? getCachedProfile(hex) : null
    if (cached && now - cached.cached_at < NOSTR_PROFILE_CACHE_TTL_SECS) {
      setProfile(npub, {
        displayName: cached.displayName,
        picture: cached.picture
      })
    } else if (hex !== null) {
      relayHexes.push(hex)
    }
  }
  if (relayHexes.length === 0) {
    return 0
  }
  const batch = await new NostrAPI(
    getNostrContactsRelays(identityRelays)
  ).fetchKind0Batch(relayHexes)
  for (const [hex, profile] of batch) {
    setProfile(safeNpubEncode(hex), {
      displayName: profile.displayName,
      picture: profile.picture
    })
  }
  if (batch.size === 0) {
    throw new Error('No peer profiles returned')
  }
  return batch.size
}

export {
  acquireChatPipeline,
  addChatListener,
  buildChatThreadAuthors,
  clearRecipientRelaysCache,
  closeActiveChatPipeline,
  deleteChatMessageForEveryone,
  deleteChatMessageForMe,
  deleteChatSessionForEveryone,
  flushChatMessages,
  getChatLiveWindow,
  getChatPipelineApi,
  getChatPipelineStatus,
  ingestChatMessage,
  invalidateChatQueries,
  isChatThreadItemDelivered,
  listChatConversationItems,
  loadChatMessageDetail,
  loadChatPeerProfiles,
  loadChatThreadItems,
  loadOlderChatHistory,
  nostrChatQueryKeys,
  removeChatReactions,
  resendChatMessage,
  resolveChatSessionId,
  restartChatPipeline,
  sendNip04Chat,
  sendChatReaction,
  sendNip17Chat,
  subscribeChatPipelineStatus,
  subscribeToIdentityChat,
  toChatThreadItem
}
export type {
  ChatIdentity,
  ChatMessageDetail,
  ChatPipelineLease,
  ChatSendResult,
  Nip17SendOptions
}
