import type { Href } from 'expo-router'
import { nip19 } from 'nostr-tools'

import type { NostrChatProtocol } from '@/types/models/Nostr'
import type { DetectedContent } from '@/utils/contentDetector'
import { parseNostrConnectUri } from '@/utils/nip46'
import { getNip19Type } from '@/utils/nostr'
import { decodeNostrContent } from '@/utils/nostrIdentity'

export function nostrAccountProfileHref(npub: string): Href {
  return { params: { npub }, pathname: '/signer/nostr/account/[npub]' }
}

/** View `targetNpub`'s profile in the context of identity `ownerNpub`. */
export function nostrContactProfileHref(
  ownerNpub: string,
  targetNpub: string
): Href {
  return {
    params: { npub: ownerNpub, targetNpub },
    pathname: '/signer/nostr/account/[npub]/contact/[targetNpub]'
  }
}

/** Own profile when `authorNpub` is identity `ownerNpub`, otherwise the author's contact profile. */
export function nostrAuthorProfileHref(
  ownerNpub: string,
  authorNpub: string
): Href {
  if (authorNpub === ownerNpub) {
    return nostrAccountProfileHref(ownerNpub)
  }
  return nostrContactProfileHref(ownerNpub, authorNpub)
}

export function nostrIndexHref(): Href {
  return '/signer/nostr'
}

export function nostrAddIdentityHref(): Href {
  return '/signer/nostr/add'
}

export function nostrGlobalRelaysHref(): Href {
  return '/signer/nostr/relays'
}

/**
 * Note screen for `nostrUri` (a `nostr:` URI or bech32 such as note1/nevent1),
 * viewed as identity `npub`.
 */
export function nostrNoteHref(npub: string, nostrUri: string): Href {
  return {
    params: { nostrUri, npub },
    pathname: '/signer/nostr/account/[npub]/note'
  }
}

export function nostrAccountHref(
  npub: string,
  segment:
    | 'blossom'
    | 'bunker'
    | 'cache'
    | 'calendar'
    | 'chat'
    | 'compose'
    | 'contacts'
    | 'files'
    | 'keys'
    | 'pow'
    | 'profile'
    | 'relays'
    | 'search'
    | 'send'
    | 'settings'
    | 'zapSettings'
): Href {
  return {
    params: { npub },
    pathname: `/signer/nostr/account/[npub]/${segment}`
  }
}

export function nostrSearchHref(npub: string, q?: string): Href {
  return {
    params: q ? { npub, q } : { npub },
    pathname: '/signer/nostr/account/[npub]/search'
  }
}

/** One calendar event of identity `npub`'s calendar, by NIP-33 coordinate. */
export function nostrCalendarEventHref(npub: string, coordinate: string): Href {
  return {
    params: { coordinate, npub },
    pathname: '/signer/nostr/account/[npub]/calendar/event'
  }
}

/** Create a calendar event, or edit the own one at `coordinate`. */
export function nostrCalendarEditHref(
  npub: string,
  { coordinate, date }: { coordinate?: string; date?: string } = {}
): Href {
  return {
    params: {
      npub,
      ...(coordinate ? { coordinate } : {}),
      ...(date ? { date } : {})
    },
    pathname: '/signer/nostr/account/[npub]/calendar/edit'
  }
}

export function nostrCalendarsHref(npub: string): Href {
  return {
    params: { npub },
    pathname: '/signer/nostr/account/[npub]/calendar/calendars'
  }
}

/** Bunker screen of `npub`, previewing a scanned `nostrconnect://` URI. */
export function nostrBunkerConnectHref(npub: string, connectUri: string): Href {
  return {
    params: { connectUri, npub },
    pathname: '/signer/nostr/account/[npub]/bunker'
  }
}

export function nostrFileDetailHref(npub: string, sha256: string): Href {
  return {
    params: { npub, sha256 },
    pathname: '/signer/nostr/account/[npub]/files/[sha256]'
  }
}

export function nostrZapDetailHref(npub: string, zapId: string): Href {
  return {
    params: { npub, zapId },
    pathname: '/signer/nostr/account/[npub]/zap/[zapId]'
  }
}

/** The default session has no `session` param, as before sessions existed. */
export function nostrChatThreadHref(
  npub: string,
  peerNpub: string,
  protocol: NostrChatProtocol,
  { sessionId }: { sessionId?: string } = {}
): Href {
  return {
    params: {
      npub,
      peer: peerNpub,
      protocol,
      ...(sessionId ? { session: sessionId } : {})
    },
    pathname: '/signer/nostr/account/[npub]/chat/[peer]'
  }
}

/** Detail page of one message in identity `npub`'s chats. */
export function nostrChatMessageHref(npub: string, messageId: string): Href {
  return {
    params: { messageId, npub },
    pathname: '/signer/nostr/account/[npub]/chat/message/[messageId]'
  }
}

export function deviceGroupChatHref(accountId: string): Href {
  return {
    params: { id: accountId },
    pathname: '/signer/bitcoin/account/[id]/settings/nostr/devicesGroupChat'
  }
}

/** Detail page of one message in a bitcoin account's devices group chat. */
export function deviceChatMessageHref(
  accountId: string,
  messageId: string
): Href {
  return {
    params: { id: accountId, messageId },
    pathname: '/signer/bitcoin/account/[id]/settings/nostr/message/[messageId]'
  }
}

function nprofileToNpub(nprofile: string): string | undefined {
  try {
    const decoded = nip19.decode(nprofile)
    return decoded.type === 'nprofile'
      ? nip19.npubEncode(decoded.data.pubkey)
      : undefined
  } catch {
    return undefined
  }
}

/**
 * Where content scanned while viewing identity `ownerNpub` leads. Secret keys
 * and anything else unsupported lead nowhere, so they never reach a route param.
 * The content detector only checks the prefix and length, so a value with a
 * bad checksum still needs a real decode before it reaches a route.
 * Bech32 also allows all-uppercase values, which make smaller QR codes, but the
 * screens compare and decode the lowercase form.
 */
export function nostrScannedContentHref(
  ownerNpub: string,
  content: Pick<DetectedContent, 'cleaned' | 'raw' | 'type'>
): Href | undefined {
  const value = content.cleaned || content.raw
  switch (content.type) {
    case 'nostr_connect': {
      if (!parseNostrConnectUri(value)) {
        return undefined
      }
      return nostrBunkerConnectHref(ownerNpub, value)
    }
    case 'nostr_note': {
      if (getNip19Type(value) !== 'note') {
        return undefined
      }
      return nostrNoteHref(ownerNpub, value.toLowerCase())
    }
    case 'nostr_nevent': {
      if (getNip19Type(value) !== 'nevent') {
        return undefined
      }
      return nostrNoteHref(ownerNpub, value.toLowerCase())
    }
    case 'nostr_npub': {
      if (getNip19Type(value) !== 'npub') {
        return undefined
      }
      return nostrAuthorProfileHref(ownerNpub, value.toLowerCase())
    }
    case 'nostr_nprofile': {
      const npub = nprofileToNpub(value)
      if (!npub) {
        return undefined
      }
      return nostrAuthorProfileHref(ownerNpub, npub)
    }
    case 'nostr_json': {
      if (decodeNostrContent(value).kind !== 'json_note') {
        return undefined
      }
      return nostrNoteHref(ownerNpub, value)
    }
    default: {
      return undefined
    }
  }
}
