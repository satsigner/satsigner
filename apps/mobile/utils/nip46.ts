import { z } from 'zod'

import {
  NOSTR_NIP46_AUTO_ALLOW_SIGN_EVENT_KINDS,
  NOSTR_NIP46_NEVER_AUTO_ALLOW_METHODS,
  NOSTR_NIP46_CONNECT_PREFIX
} from '@/constants/nostr'
import { t } from '@/locales'
import type {
  Nip46IncomingRequest,
  Nip46Method,
  Nip46ParsedUri,
  Nip46Session,
  NostrIdentity
} from '@/types/models/Nostr'
import { formatNpub } from '@/utils/format'
import { isLentFromChat, isOpenBunkerOffer } from '@/utils/nip46Bunker'
import { safeNpubEncode } from '@/utils/nostr'
import { isNostrTags } from '@/utils/nostrEvent'
import { isRecord } from '@/utils/object'
import { isWssUrl } from '@/utils/url'

const HEX_PUBKEY_REGEX = /^[0-9a-f]{64}$/

const Nip46RequestPayloadSchema = z.object({
  id: z.string().min(1),
  method: z.string().min(1),
  params: z.unknown().optional()
})

const Nip46ParamsSchema = z.array(z.unknown())

function isNostrConnectUri(data: string): boolean {
  return data.trim().toLowerCase().startsWith(NOSTR_NIP46_CONNECT_PREFIX)
}

/** A stored session can only be live while its bunker runs in this process. */
export function toRestoredNip46Session(session: Nip46Session): Nip46Session {
  const isLive =
    session.connectionStatus === 'connected' ||
    session.connectionStatus === 'connecting'
  return isLive ? { ...session, connectionStatus: 'disconnected' } : session
}

export function parseNostrConnectUri(uri: string): Nip46ParsedUri | null {
  const trimmed = uri.trim()
  if (!isNostrConnectUri(trimmed)) {
    return null
  }

  try {
    const withoutScheme = trimmed.slice(NOSTR_NIP46_CONNECT_PREFIX.length)
    const questionMarkIndex = withoutScheme.indexOf('?')

    const clientPubkey =
      questionMarkIndex === -1
        ? withoutScheme
        : withoutScheme.slice(0, questionMarkIndex)

    if (!HEX_PUBKEY_REGEX.test(clientPubkey)) {
      return null
    }

    const queryString =
      questionMarkIndex === -1 ? '' : withoutScheme.slice(questionMarkIndex + 1)

    const params = new URLSearchParams(queryString)

    const relays = params
      .getAll('relay')
      .map((relay) => relay.trim())
      .filter(isWssUrl)
    if (relays.length === 0) {
      return null
    }

    const secret = params.get('secret') ?? undefined
    const name = params.get('name') ?? undefined
    const perms = params.get('perms') ?? undefined

    return { clientPubkey, name, perms, relays, secret }
  } catch {
    return null
  }
}

/**
 * Parses a decrypted NIP-46 request payload. Null when the id or method is
 * missing. Params keep their positions: a non-list is treated as empty and
 * entries that are not strings become ''.
 */
export function parseNip46Request(value: unknown): Nip46IncomingRequest | null {
  const payload = Nip46RequestPayloadSchema.safeParse(value)
  if (!payload.success) {
    return null
  }
  const params = Nip46ParamsSchema.safeParse(payload.data.params)
  return {
    id: payload.data.id,
    method: payload.data.method,
    params: params.success
      ? params.data.map((param) => (typeof param === 'string' ? param : ''))
      : []
  }
}

export function buildNip46ResponsePayload(
  id: string,
  result: string | null,
  error: string | null
): string {
  const payload: Record<string, string> = { id }
  if (result !== null) {
    payload.result = result
  }
  if (error !== null) {
    payload.error = error
  }
  return JSON.stringify(payload)
}

export function getMethodLabel(method: string): string {
  switch (method) {
    case 'sign_event': {
      return t('nip46.approval.signEvent')
    }
    case 'get_public_key': {
      return t('nip46.approval.getPublicKey')
    }
    case 'nip04_encrypt':
    case 'nip44_encrypt': {
      return t('nip46.approval.encrypt')
    }
    case 'nip04_decrypt':
    case 'nip44_decrypt': {
      return t('nip46.approval.decrypt')
    }
    default: {
      return method
    }
  }
}

type Nip46EventPreview = {
  content: string
  createdAt?: number
  kind: number
  tags: string[][]
}

// The approval UI must show the user exactly what is being signed: the full
// content and every tag. Truncating or omitting fields lets a malicious
// client hide the real payload behind a benign-looking preview.
export function getEventPreview(params: string[]): Nip46EventPreview | null {
  try {
    const parsed: unknown = JSON.parse(params[0])
    if (!isRecord(parsed)) {
      return null
    }
    return {
      content: typeof parsed.content === 'string' ? parsed.content : '',
      createdAt:
        typeof parsed.created_at === 'number' ? parsed.created_at : undefined,
      kind: typeof parsed.kind === 'number' ? parsed.kind : 1,
      tags: isNostrTags(parsed.tags) ? parsed.tags : []
    }
  } catch {
    return null
  }
}

function getSignEventKind(params: string[]): number | null {
  try {
    const parsed: unknown = JSON.parse(params[0])
    return isRecord(parsed) && typeof parsed.kind === 'number'
      ? parsed.kind
      : null
  } catch {
    return null
  }
}

// Whether a stored "always allow" permission may be honored for this request.
// Decryption methods and signing of sensitive/unknown event kinds always
// require explicit user approval.
export function canAutoApproveRequest(
  method: Nip46Method,
  params: string[]
): boolean {
  if (NOSTR_NIP46_NEVER_AUTO_ALLOW_METHODS.includes(method)) {
    return false
  }
  if (method === 'sign_event') {
    const kind = getSignEventKind(params)
    return (
      kind !== null && NOSTR_NIP46_AUTO_ALLOW_SIGN_EVENT_KINDS.includes(kind)
    )
  }
  return true
}

export function canNostrIdentitySignRemotely(
  identity: Pick<NostrIdentity, 'isWatchOnly' | 'nsec'> | undefined
): boolean {
  return identity?.isWatchOnly === false && Boolean(identity.nsec)
}

/** What the sessions list calls a client, before and after it connects. */
/** Apps choose their own name; the key is what tells two of them apart. */
export function formatNip46ClientKey(clientPubkey: string): string {
  return formatNpub(safeNpubEncode(clientPubkey), 'xl')
}

export function getNip46SessionName(session: Nip46Session): string {
  if (isOpenBunkerOffer(session)) {
    return t('nip46.offerWaiting')
  }
  if (isLentFromChat(session)) {
    return session.clientName ?? t('nip46.lentFromChat')
  }
  return session.clientName ?? t('nip46.unknownApp')
}
