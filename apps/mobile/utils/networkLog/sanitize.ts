import {
  NETWORK_EVENTS_SECRET_URL,
  NETWORK_LOG_MAX_ERROR_LENGTH,
  NETWORK_LOG_MAX_URL_LENGTH,
  NETWORK_LOG_RAW_LENGTH_FACTOR
} from '@/constants/networkLog'
import type { NetworkEvent } from '@/types/models/NetworkLog'
import { BASE58, BECH32, REDACTED, redactSecrets } from '@/utils/redactSecrets'

// The second form covers passwords with an unescaped `/`, `?` or `#`. A port
// before a path that holds an `@` is not one. Repeats are bounded, as errors
// and image URLs come from strangers.
const URL_CREDENTIALS =
  /([a-z][a-z0-9+.-]{0,20}:\/\/)(?:[^/?#\s]*|[^/?#\s@:[]{0,256}:(?!\d{1,5}[/?#])[^\s@]{0,256})@/gi
const SECRET_QUERY_PARAM =
  /([?&](?:[\w.%[-]{0,32}(?:bearer|credential|jwt|macaroon|mnemonic|nsec|passphrase|passwd|password|preimage|priv(?:ate)?_?key|secret|signature|token)(?:\]|%5D)?|(?:[\w.-]{0,32}[_-])?(?:auth|key)|accesskey|apikey|authorization|k1|pass|pin|pwd|seed|sig)=)[^&#\s]*/gi

// Whoever knows a mint quote id can claim the ecash once it is paid.
const CASHU_QUOTE_ID = /(\/v1\/(?:melt|mint)\/quote\/[^/?#\s]+\/)[^/?#\s]+/gi

// A withdraw link opened on a pay page is fetched as a pay link.
const LNURL_WITHDRAW_PATH = /(\/(?:lnurlw|withdraw)\/)[^?#\s]+/gi

// The log outlives the unlocked session of a password-protected account, so it
// must not list addresses or transactions. The `v2` paths are Branta lookups.
const WALLET_LOOKUP_ID =
  /(\/(?:address|tx|v2\/(?:payments|verify))\/)[^/?#\s]+/gi

// Servers quote these in errors, some with the whole raw transaction.
const LONG_HEX = /[0-9a-f]{64,}/gi
const SEGWIT_ADDRESS = new RegExp(`\\b(?:bc|bcrt|tb)1[${BECH32}]{20,}`, 'gi')
// Testnet ones start with a letter, so a digit tells them from a long word.
const LEGACY_ADDRESS = new RegExp(
  `\\b(?:[123]|[mn](?=\\w*\\d))[${BASE58}]{25,34}\\b`,
  'g'
)
const EXTENDED_PUBLIC_KEY = new RegExp(`\\b[a-zA-Z]pub[${BASE58}]{100,}`, 'g')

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
      .replace(WALLET_LOOKUP_ID, `$1${REDACTED}`)
  )
}

function maskWalletData(text: string): string {
  return text
    .replace(LONG_HEX, REDACTED)
    .replace(SEGWIT_ADDRESS, REDACTED)
    .replace(LEGACY_ADDRESS, REDACTED)
    .replace(EXTENDED_PUBLIC_KEY, REDACTED)
}

function maskUrl(url: string, event: NetworkEvent): string {
  if (!NETWORK_EVENTS_SECRET_URL.has(event)) {
    return url.replace(URL_FRAGMENT, `#${REDACTED}`)
  }
  const origin = URL_ORIGIN.exec(url)?.[0]
  return origin ? `${origin}/${REDACTED}` : REDACTED
}

export function sanitizeNetworkUrl(url: string, event: NetworkEvent): string {
  const raw = url.slice(
    0,
    NETWORK_LOG_MAX_URL_LENGTH * NETWORK_LOG_RAW_LENGTH_FACTOR
  )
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
  const raw = message.slice(
    0,
    NETWORK_LOG_MAX_ERROR_LENGTH * NETWORK_LOG_RAW_LENGTH_FACTOR
  )
  const text = maskUrlSecrets(raw).replace(URL_IN_TEXT, (url) =>
    maskUrl(url, event)
  )
  return truncate(maskWalletData(text), NETWORK_LOG_MAX_ERROR_LENGTH)
}
