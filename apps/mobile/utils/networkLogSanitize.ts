import {
  NETWORK_EVENTS_SECRET_URL,
  NETWORK_LOG_MAX_ERROR_LENGTH,
  NETWORK_LOG_MAX_URL_LENGTH
} from '@/constants/networkLog'
import type { NetworkEvent } from '@/types/models/NetworkLog'
import { REDACTED, redactSecrets } from '@/utils/redactSecrets'

const URL_CREDENTIALS = /([a-z][a-z0-9+.-]*:\/\/)[^/?#\s]*@/gi
const SECRET_QUERY_PARAM =
  /([?&](?:access_token|api_?key|auth|authorization|k1|key|macaroon|pass|password|pin|preimage|secret|sig|signature|token)=)[^&#\s]*/gi

// Whoever knows a mint quote id can claim the ecash once it is paid.
const CASHU_QUOTE_ID = /(\/v1\/(?:melt|mint)\/quote\/[^/?#\s]+\/)[^/?#\s]+/gi
const URL_ORIGIN = /^[a-z][a-z0-9+.-]*:\/\/[^/?#\s]*/i
const URL_IN_TEXT = /[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi

function truncate(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength)}…`
}

function maskUrlSecrets(text: string): string {
  return redactSecrets(
    text
      .replace(URL_CREDENTIALS, '$1')
      .replace(SECRET_QUERY_PARAM, `$1${REDACTED}`)
      .replace(CASHU_QUOTE_ID, `$1${REDACTED}`)
  )
}

function originOnly(url: string): string {
  const origin = URL_ORIGIN.exec(url)?.[0]
  return origin ? `${origin}/${REDACTED}` : REDACTED
}

export function sanitizeNetworkUrl(url: string, event: NetworkEvent): string {
  const masked = maskUrlSecrets(url)
  return truncate(
    NETWORK_EVENTS_SECRET_URL.has(event) ? originOnly(masked) : masked,
    NETWORK_LOG_MAX_URL_LENGTH
  )
}

/** Error text can quote the request URL, so it gets the same masking. */
export function sanitizeNetworkError(
  message: string,
  event: NetworkEvent
): string {
  const masked = maskUrlSecrets(message)
  return truncate(
    NETWORK_EVENTS_SECRET_URL.has(event)
      ? masked.replace(URL_IN_TEXT, originOnly)
      : masked,
    NETWORK_LOG_MAX_ERROR_LENGTH
  )
}
