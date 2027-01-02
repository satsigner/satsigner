export const REDACTED = '[redacted]'

export const BASE58 = '1-9A-HJ-NP-Za-km-z'
export const BECH32 = '02-9ac-hj-np-z'

const EXTENDED_PRIVATE_KEY = new RegExp(`\\b[a-zA-Z]prv[${BASE58}]{100,}`, 'g')
const NOSTR_SECRET_KEY = new RegExp(`\\bnsec1[${BECH32}]{20,}`, 'gi')
// Mainnet (5, K, L) and testnet (9, c) WIF private keys.
const WIF_PRIVATE_KEY = new RegExp(`\\b[5KLc9][${BASE58}]{50,51}\\b`, 'g')
// Repeats are bounded: strangers choose some of this text, and open ones
// backtrack for seconds on a crafted image URL.
const LABELLED_HEX_SECRET =
  /((?:priv|secret|seed|nsec|macaroon)\w{0,32}(?:\s{1,8}key)?["']?\s{0,8}[:=]?\s{0,8}["']?)(?:0x)?[0-9a-f]{64,128}\b/gi
const CASHU_TOKEN = /\bcashu[AB][A-Za-z0-9+/=_-]+/g
const LND_MACAROON_HEX = /\b0201036c6e64[0-9a-fA-F]+/gi
const LND_MACAROON_B64 = /\bAgEDbG5k[A-Za-z0-9+/=_-]+/g
const BUNKER_SECRET_PARAM = /(\bsecret=)[^&\s"']+/gi
const BASE64_PSBT = /cHNidP8[A-Za-z0-9+/=_-]*/g
const HEX_PSBT = /\b70736274ff[0-9a-fA-F]*/gi

/**
 * Masks the secrets most likely to reach a log line. Mnemonics are not
 * caught: word lists look like ordinary text.
 */
export function redactSecrets(text: string): string {
  return text
    .replace(EXTENDED_PRIVATE_KEY, REDACTED)
    .replace(NOSTR_SECRET_KEY, REDACTED)
    .replace(WIF_PRIVATE_KEY, REDACTED)
    .replace(LABELLED_HEX_SECRET, `$1${REDACTED}`)
    .replace(CASHU_TOKEN, REDACTED)
    .replace(LND_MACAROON_HEX, REDACTED)
    .replace(LND_MACAROON_B64, REDACTED)
    .replace(BUNKER_SECRET_PARAM, `$1${REDACTED}`)
    .replace(BASE64_PSBT, REDACTED)
    .replace(HEX_PSBT, REDACTED)
}
