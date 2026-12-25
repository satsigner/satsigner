import {
  NETWORK_EVENTS_SECRET_URL,
  NETWORK_LOG_MAX_ERROR_LENGTH,
  NETWORK_LOG_MAX_URL_LENGTH
} from '@/constants/networkLog'
import type { NetworkEvent } from '@/types/models/NetworkLog'
import { REDACTED, redactSecrets } from '@/utils/redactSecrets'

// Servers choose the text of errors, and nostr posts the URLs of images. Input
// is cut to this multiple of the output length, and repeats are bounded, so
// hostile text cannot stall the JS thread in a regex.
const RAW_LENGTH_FACTOR = 4

// The second form covers passwords with an unescaped `/`, `?` or `#`. A port
// before a path that holds an `@` is not one.
const URL_CREDENTIALS =
  /([a-z][a-z0-9+.-]{0,20}:\/\/)(?:[^/?#\s]*|[^/?#\s@:[]{0,256}:(?!\d{1,5}[/?#])[^\s@]{0,256})@/gi
const SECRET_QUERY_PARAM =
  /([?&](?:[\w.%[-]{0,32}(?:bearer|credential|jwt|macaroon|mnemonic|nsec|passphrase|passwd|password|preimage|priv(?:ate)?_?key|secret|signature|token)(?:\]|%5D)?|(?:[\w.-]{0,32}[_-])?(?:auth|key)|accesskey|apikey|authorization|k1|pass|pin|pwd|seed|sig)=)[^&#\s]*/gi

// Whoever knows a mint quote id can claim the ecash once it is paid.
const CASHU_QUOTE_ID = /(\/v1\/(?:melt|mint)\/quote\/[^/?#\s]+\/)[^/?#\s]+/gi

// A withdraw link opened on a pay page is fetched as a pay link.
const LNURL_WITHDRAW_PATH = /(\/(?:lnurlw|withdraw)\/)[^?#\s]+/gi

// Never sent to the server, and home of keys: payjoin sessions, shared files.
const URL_FRAGMENT = /#.*$/s
const URL_ORIGIN = /^[a-z][a-z0-9+.-]*:\/\/[^/?#\s]*/i
const URL_IN_TEXT = /[a-z][a-z0-9+.-]{0,20}:\/\/[^\s"'<>]+/gi

function truncate(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength)}…`
}

function maskUrlSecrets(text: string): string {
  return redactSecrets(
    text
      .replace(URL_CREDENTIALS, '$1')
      .replace(SECRET_QUERY_PARAM, `$1${REDACTED}`)
      .replace(CASHU_QUOTE_ID, `$1${REDACTED}`)
      .replace(LNURL_WITHDRAW_PATH, `$1${REDACTED}`)
  )
}

function maskUrl(url: string, event: NetworkEvent): string {
  if (!NETWORK_EVENTS_SECRET_URL.has(event)) {
    return url.replace(URL_FRAGMENT, `#${REDACTED}`)
  }
  const origin = URL_ORIGIN.exec(url)?.[0]
  return origin ? `${origin}/${REDACTED}` : REDACTED
}

export function sanitizeNetworkUrl(url: string, event: NetworkEvent): string {
  const raw = url.slice(0, NETWORK_LOG_MAX_URL_LENGTH * RAW_LENGTH_FACTOR)
  return truncate(
    maskUrl(maskUrlSecrets(raw), event),
    NETWORK_LOG_MAX_URL_LENGTH
  )
}

/** Error text can quote the request URL, so it gets the same masking. */
export function sanitizeNetworkError(
  message: string,
  event: NetworkEvent
): string {
  const raw = message.slice(0, NETWORK_LOG_MAX_ERROR_LENGTH * RAW_LENGTH_FACTOR)
  return truncate(
    maskUrlSecrets(raw).replace(URL_IN_TEXT, (url) => maskUrl(url, event)),
    NETWORK_LOG_MAX_ERROR_LENGTH
  )
}
