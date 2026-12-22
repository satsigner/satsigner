import {
  BTC_DECIMALS,
  MAX_BLOCK_WEIGHT,
  SATS_PER_BITCOIN
} from '@/constants/btc'
import {
  ADDRESS_TRUNCATE_CHARS,
  ADDRESS_TRUNCATE_CHARS_COMPACT,
  ADDRESS_TRUNCATE_CHARS_DEFAULT,
  BILLIARD,
  BYTE_UNIT_DECIMALS,
  BYTES_PER_KB,
  COMPACT_LONG_OPTS,
  FILE_SIZE_UNITS,
  PUBKEY_SHORT_HEAD_CHARS,
  PUBKEY_SHORT_TAIL_CHARS,
  QUADRILLION,
  TRILLIARD,
  TRILLION_LONG,
  TXID_TRUNCATE_CHARS,
  TXID_TRUNCATE_CHARS_COMPACT,
  TXID_TRUNCATE_CHARS_TINY,
  TXID_TRUNCATE_CHARS_WIDE
} from '@/constants/format'
import {
  LN_KEY_SHORT_HEAD_CHARS,
  LN_KEY_SHORT_TAIL_CHARS
} from '@/constants/lightning'
import {
  NOSTR_NPUB_SHORT_HEAD_CHARS,
  NOSTR_NPUB_SHORT_TAIL_CHARS,
  NPUB_TRUNCATE_CHARS_LG,
  NPUB_TRUNCATE_CHARS_MD,
  NPUB_TRUNCATE_CHARS_SM,
  NPUB_TRUNCATE_CHARS_XL,
  NPUB_TRUNCATE_CHARS_XS
} from '@/constants/nostr'
import { PRIVACY_MASK } from '@/constants/privacy'
import {
  DAYS_PER_MONTH,
  DAYS_PER_WEEK,
  DAYS_PER_YEAR,
  HOURS_PER_DAY,
  MINUTES_PER_HOUR,
  MS_PER_SECOND,
  SECONDS_PER_MINUTE
} from '@/constants/time'
import { i18n, t } from '@/locales'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import type { PageParams } from '@/types/navigation/page'
import type { CurrencyUnit } from '@/types/ui/displayPreferences'
import type { AddressSize, NpubSize, TxIdSize } from '@/types/ui/format'

const TIME_FORMATTER = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: 'numeric'
})
const SHORT_MONTH_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short'
})
const DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  year: 'numeric'
})
const compactLongFormattersByLocale = new Map<
  string,
  { exact: Intl.NumberFormat; rounded: Intl.NumberFormat }
>()

/**
 * Middle-truncate a string to `headChars` leading and `tailChars` trailing
 * characters joined by an ellipsis (e.g. "abcd...wxyz"). `tailChars` defaults
 * to `headChars`. `formatAddress`, `formatShortPubkey`, `formatNpub` and
 * `formatLnKey` are thin aliases that pass their conventional widths.
 */
function truncate(value: string, headChars: number, tailChars = headChars) {
  // Truncating would show every character (plus misleading dots) or overlap
  // the head and tail slices, so just return the whole value.
  if (value.length <= headChars + tailChars) {
    return value
  }

  // slice(-0) returns the whole string, so guard against an empty tail.
  const tail = tailChars > 0 ? value.slice(-tailChars) : ''
  return `${value.slice(0, headChars)}...${tail}`
}

/**
 * Truncate an address. Without `size` it keeps the standard 8-char form;
 * 'default' is the narrower 6-char variant and 'compact' the 4-char one used
 * in dense charts.
 */
function formatAddress(address: string, size?: AddressSize) {
  switch (size) {
    case 'compact': {
      return truncate(address, ADDRESS_TRUNCATE_CHARS_COMPACT)
    }
    case 'default': {
      return truncate(address, ADDRESS_TRUNCATE_CHARS)
    }
    default: {
      return truncate(address, ADDRESS_TRUNCATE_CHARS_DEFAULT)
    }
  }
}

function formatNumber(
  n: number,
  decimals = 0,
  padding = false,
  separator = ' '
) {
  const formatted = padding
    ? (n / SATS_PER_BITCOIN).toFixed(BTC_DECIMALS)
    : n.toLocaleString(undefined, {
        maximumFractionDigits: decimals,
        minimumFractionDigits: decimals
      })

  // Locales such as de-DE group thousands with '.', so there can be many parts.
  const [firstPart, ...otherParts] = formatted.split('.')
  const groupedFirstPart = firstPart.replaceAll(
    /(\d)(?=(\d{3})+(?!\d))/g,
    `$1${separator}`
  )

  return [groupedFirstPart, ...otherParts].join('.')
}

// Rounded amount label that hides the value when privacy mode is on.
function formatMaskedNumber(n: number, privacyMode: boolean) {
  return privacyMode ? PRIVACY_MASK : formatNumber(Math.round(n))
}

function formatMaskedFiat(fiat: number, privacyMode: boolean) {
  return privacyMode ? PRIVACY_MASK : formatNumber(fiat, 2)
}

function getCurrencyUnitLabel(currencyUnit: CurrencyUnit = 'sats') {
  return currencyUnit === 'btc' ? t('bitcoin.btc') : t('bitcoin.sats')
}

function formatSpacedSatsAmount(
  sats: number,
  decimals = 0,
  currencyUnit: CurrencyUnit = 'sats',
  useZeroPadding = false
) {
  const zeroPadding = useZeroPadding || currencyUnit === 'btc'
  return formatNumber(sats, decimals, zeroPadding).replaceAll(
    /(\d)(?=(\d{3})+(?!\d))/g,
    '$1 '
  )
}

function formatMaskedSats(
  sats: number,
  privacyMode: boolean,
  currencyUnit: CurrencyUnit = 'sats',
  useZeroPadding = false
) {
  const unit = getCurrencyUnitLabel(currencyUnit)
  if (privacyMode) {
    return `${PRIVACY_MASK} ${unit}`
  }
  const zeroPadding = useZeroPadding || currencyUnit === 'btc'
  return `${formatNumber(Math.round(sats), 0, zeroPadding)} ${unit}`
}

/**
 * Chart / UI fee-rate label. Sub-1 sat/vB must not round to "0".
 * Below 1 → two decimals (e.g. 0.39); below 10 with a fraction → one decimal;
 * otherwise → integer.
 */
function formatFeeRateSatPerVb(feeRate: number): string {
  if (!Number.isFinite(feeRate) || feeRate <= 0) {
    return '0'
  }
  if (feeRate < 1) {
    return formatNumber(feeRate, 2)
  }
  if (feeRate < 10 && feeRate % 1 !== 0) {
    return formatNumber(feeRate, 1)
  }
  return formatNumber(Math.round(feeRate), 0)
}

function formatTime(date: Date) {
  return TIME_FORMATTER.format(date).replace(' ', '').toLowerCase()
}

/**
 * Nostr note and zap cards: `Apr 15, 26` (MMM DD, YY). `unixSeconds` is event `created_at`.
 */
function formatNostrCardDate(unixSeconds: number): string {
  if (!unixSeconds) {
    return ''
  }
  const d = new Date(unixSeconds * MS_PER_SECOND)
  const dd = String(d.getDate()).padStart(2, '0')
  const mmm = SHORT_MONTH_FORMATTER.format(d)
  const yyyy = String(d.getFullYear())
  return `${mmm} ${dd}, ${yyyy} · ${formatTime(d)}`
}

function formatDate(date: Date | string | number) {
  const dateObj =
    typeof date === 'string' || typeof date === 'number' ? new Date(date) : date

  return DATE_FORMATTER.format(dateObj)
}

function formatTimestamp(date: Date) {
  return Math.floor(date.getTime() / MS_PER_SECOND)
}

function formatPageUrl(path: string, params: PageParams) {
  let url = `/${path || ''}`

  for (const [key, paramValue] of Object.entries(params)) {
    const value = String(paramValue)
    url = url.replace(new RegExp(`\\[${key}\\]`), value)
  }

  url = url.replace(/index$/, '')

  return url
}

function formatPercentualChange(value: number, base: number) {
  if (value > base) {
    return `+${formatNumber(((value - base) * 100) / base, 1)}%`
  }
  return `-${formatNumber(((base - value) * 100) / base, 1)}%`
}

function formatFiatPrice(sats: number, btcPrice: number) {
  return formatNumber((sats * btcPrice) / SATS_PER_BITCOIN, 2)
}

function formatConfirmationCount(confirmations: number) {
  if (confirmations < 1000) {
    return `${confirmations}`
  }

  if (confirmations < 1_000_000) {
    const roundedValue = Math.round(confirmations / 1000)
    return `~${roundedValue}k`
  }

  const roundedValue = Math.round(confirmations / 1_000_000)

  return `~${roundedValue}M`
}

/** `null` is a mined transaction whose count is not known yet. */
function formatConfirmations(confirmations: number | null) {
  if (confirmations === null) {
    return t('bitcoin.confirmations.confirmed')
  }

  if (confirmations <= 0) {
    return t('bitcoin.confirmations.unconfirmed')
  }

  if (confirmations === 1) {
    return t('bitcoin.confirmations.oneBlock')
  }

  return t('bitcoin.confirmations.manyBlocks', {
    blocks: formatConfirmationCount(confirmations)
  })
}

function formatShortConfirmations(confirmations: number | null) {
  if (confirmations === null) {
    return t('bitcoin.confirmations.confirmed')
  }

  if (confirmations <= 0) {
    return t('bitcoin.confirmations.unconfirmed')
  }

  if (confirmations === 1) {
    return t('bitcoin.confirmations.oneConf')
  }

  return t('bitcoin.confirmations.manyConfs', {
    blocks: formatConfirmationCount(confirmations)
  })
}

/** `null` is a mined transaction whose count is not known yet. */
function formatConfirmationsWithBlock(
  confirmations: number | null,
  blockHeight: number
) {
  return `${formatShortConfirmations(confirmations)} • ${blockHeight.toLocaleString('en-US')}`
}

type TimeFromNow = [
  number,
  'year' | 'month' | 'week' | 'day' | 'hour' | 'minute' | 'second'
]

function formatTimeFromNow(milliseconds: number): TimeFromNow {
  const seconds = milliseconds / MS_PER_SECOND
  const minutes = seconds / SECONDS_PER_MINUTE
  const hours = minutes / MINUTES_PER_HOUR
  const days = hours / HOURS_PER_DAY
  const weeks = days / DAYS_PER_WEEK
  const months = days / DAYS_PER_MONTH
  const years = days / DAYS_PER_YEAR

  if (years >= 1) {
    return [years, 'year']
  }
  if (months >= 1) {
    return [months, 'month']
  }
  if (weeks >= 1) {
    return [weeks, 'week']
  }
  if (days >= 1) {
    return [days, 'day']
  }
  if (hours >= 1) {
    return [hours, 'hour']
  }
  if (minutes >= 1) {
    return [minutes, 'minute']
  }
  return [seconds, 'second']
}

function txIdTruncateChars(size: TxIdSize): number {
  switch (size) {
    case 'tiny': {
      return TXID_TRUNCATE_CHARS_TINY
    }
    case 'compact': {
      return TXID_TRUNCATE_CHARS_COMPACT
    }
    case 'wide': {
      return TXID_TRUNCATE_CHARS_WIDE
    }
    default: {
      return TXID_TRUNCATE_CHARS
    }
  }
}

function formatTxId(txid: string, size: TxIdSize = 'default') {
  if (!txid) {
    return ''
  }
  const character = txIdTruncateChars(size)
  if (txid.includes('...') || txid.length <= character * 2 + 3) {
    return txid
  }

  const beginning = txid.slice(0, character)
  const end = txid.slice(txid.length - character)
  return `${beginning}...${end}`
}

function formatShortPubkey(pubkey: string) {
  return truncate(pubkey, PUBKEY_SHORT_HEAD_CHARS, PUBKEY_SHORT_TAIL_CHARS)
}

/**
 * Truncate an npub. Without `size` it keeps the conventional 12/4 short form;
 * with `size` it middle-truncates to the matching symmetric NPUB tier.
 */
function formatNpub(npub: string, size?: NpubSize) {
  switch (size) {
    case 'xs': {
      return truncate(npub, NPUB_TRUNCATE_CHARS_XS)
    }
    case 'sm': {
      return truncate(npub, NPUB_TRUNCATE_CHARS_SM)
    }
    case 'md': {
      return truncate(npub, NPUB_TRUNCATE_CHARS_MD)
    }
    case 'lg': {
      return truncate(npub, NPUB_TRUNCATE_CHARS_LG)
    }
    case 'xl': {
      return truncate(npub, NPUB_TRUNCATE_CHARS_XL)
    }
    default: {
      return truncate(
        npub,
        NOSTR_NPUB_SHORT_HEAD_CHARS,
        NOSTR_NPUB_SHORT_TAIL_CHARS
      )
    }
  }
}

function formatLnKey(pubkey: string) {
  return truncate(pubkey, LN_KEY_SHORT_HEAD_CHARS, LN_KEY_SHORT_TAIL_CHARS)
}

function formatTxOutputToUtxo(
  tx: Transaction | undefined,
  vout: number,
  keychain: 'internal' | 'external' = 'external'
): Utxo | undefined {
  if (!tx || !tx.vout[vout]) {
    return undefined
  }
  const output = tx.vout[vout]
  return {
    addressTo: output.address,
    keychain,
    label: output.label,
    script: output.script,
    timestamp: tx.timestamp,
    txid: tx.id,
    value: output.value,
    vout
  }
}

/** A block's weight against the consensus limit, e.g. "1,039,432 / 4,000,000 WU". */
function formatBlockWeight(weight: number): string {
  return `${formatNumber(weight)} / ${formatNumber(MAX_BLOCK_WEIGHT)} WU`
}

const SMALL_DIFFICULTY_SIGNIFICANT_DIGITS = 4

// Signet and regtest difficulties sit below 1, so whole numbers would show 0.
function formatDifficulty(difficulty: number): string {
  if (difficulty >= 1) {
    return difficulty.toLocaleString(undefined, { maximumFractionDigits: 0 })
  }
  return difficulty.toLocaleString(undefined, {
    maximumSignificantDigits: SMALL_DIFFICULTY_SIGNIFICANT_DIGITS
  })
}

/**
 * Human-readable byte size (B/KB/MB/GB). `base` selects SI (1000, default) or
 * binary (1024) units. Bytes stay whole, larger units keep per-unit decimals
 * with trailing zeros stripped ("2 KB", "1.5 MB").
 */
function formatBytes(bytes: number, base: number = BYTES_PER_KB): string {
  const maxUnitIndex = FILE_SIZE_UNITS.length - 1
  const unitIndex =
    bytes < base
      ? 0
      : Math.min(maxUnitIndex, Math.floor(Math.log(bytes) / Math.log(base)))
  const value = bytes / base ** unitIndex
  const rounded = Number(value.toFixed(BYTE_UNIT_DECIMALS[unitIndex]))

  return `${rounded} ${FILE_SIZE_UNITS[unitIndex]}`
}

function formatScaledWord(
  num: number,
  divisor: number,
  wordKey: string
): string {
  const isNegative = num < 0
  const abs = Math.abs(num)
  const rounded = Math.round(abs / divisor)
  const approx = rounded * divisor !== abs ? '~' : ''
  const word = t(`numbers.${wordKey}`)
  const plural = rounded > 1 ? 's' : ''
  return `${isNegative ? '-' : ''}${approx}${rounded} ${word}${plural}`
}

function formatLargeNumber(
  num: number,
  european = false,
  locale = i18n.locale
): string {
  if (!Number.isFinite(num) || num === 0 || Math.abs(num) < 1e3) {
    return ''
  }

  if (european && Math.abs(num) >= BILLIARD) {
    if (Math.abs(num) >= TRILLIARD) {
      return formatScaledWord(num, TRILLIARD, 'trilliard')
    }
    if (Math.abs(num) >= TRILLION_LONG) {
      return formatScaledWord(num, TRILLION_LONG, 'trillion')
    }
    return formatScaledWord(num, BILLIARD, 'billiard')
  }

  if (!european && Math.abs(num) >= QUADRILLION) {
    return formatScaledWord(num, QUADRILLION, 'quadrillion')
  }

  const formatters = getCompactLongFormatters(european ? 'fr' : locale)
  const exact = formatters.exact.format(num)
  const rounded = formatters.rounded.format(num)

  return (exact !== rounded ? '~' : '') + rounded
}

function getCompactLongFormatters(locale: string) {
  const cached = compactLongFormattersByLocale.get(locale)
  if (cached) {
    return cached
  }
  const formatters = {
    exact: new Intl.NumberFormat(locale, {
      ...COMPACT_LONG_OPTS,
      maximumFractionDigits: 20
    }),
    rounded: new Intl.NumberFormat(locale, {
      ...COMPACT_LONG_OPTS,
      maximumFractionDigits: 0
    })
  }
  compactLongFormattersByLocale.set(locale, formatters)
  return formatters
}

function trimOnionAddress(url: string): string {
  const onionMatch = url.match(/([a-z2-7]{16,56}\.onion)(:\d+)?/i)
  if (!onionMatch) {
    return url
  }

  const [, fullOnion, matchedPort] = onionMatch
  const port = matchedPort || ''

  const onionPart = fullOnion.replace('.onion', '')
  const first5 = onionPart.slice(0, 5)
  const last5 = onionPart.slice(-5)

  const trimmedOnion = `${first5}...${last5}.onion${port}`

  return url.replace(onionMatch[0], trimmedOnion)
}

/** BTC as a decimal string without trailing zeros, e.g. 0.00150000 → "0.0015". */
function formatBtc(btc: number) {
  return btc.toFixed(BTC_DECIMALS).replace(/\.?0+$/, '')
}

/** Sats as a BTC decimal string without trailing zeros, e.g. 150000 → "0.0015". */
function formatSatsAsBtc(sats: number) {
  return formatBtc(sats / SATS_PER_BITCOIN)
}

const SHORT_SATS_THOUSAND = 1000
const SHORT_SATS_TEN_THOUSAND = 10_000
const SHORT_SATS_MILLION = 1_000_000
const SHORT_SATS_TEN_MILLION = 10_000_000

type Rounding = (value: number) => number

function formatShortScaled(
  amount: number,
  divisor: number,
  round: Rounding
): string {
  const scaled = round(amount / (divisor / 10)) / 10
  return Number.isInteger(scaled) ? String(scaled) : scaled.toFixed(1)
}

function formatShortSatsNumber(sats: number, round: Rounding): string {
  if (sats < SHORT_SATS_THOUSAND) {
    return String(sats)
  }
  if (sats < SHORT_SATS_TEN_THOUSAND) {
    return `${formatShortScaled(sats, SHORT_SATS_THOUSAND, round)}k`
  }
  const thousands = round(sats / SHORT_SATS_THOUSAND)
  if (thousands < SHORT_SATS_THOUSAND) {
    return `${thousands}k`
  }
  if (sats < SHORT_SATS_TEN_MILLION) {
    return `${formatShortScaled(sats, SHORT_SATS_MILLION, round)}m`
  }
  return `${round(sats / SHORT_SATS_MILLION)}m`
}

/**
 * Compact sats label: "12 sats", "1.4k sats", "43k sats". A lower bound
 * (more may exist than were counted) reads "1.4k+ sats" and rounds down, so
 * it never claims more than was counted.
 */
function formatShortSats(amount: number, isLowerBound = false): string {
  const round = isLowerBound ? Math.floor : Math.round
  const sats = Math.max(0, round(amount))
  const plus = isLowerBound ? '+' : ''
  return `${formatShortSatsNumber(sats, round)}${plus} ${t('bitcoin.sats')}`
}

export {
  formatAddress,
  formatBtc,
  formatBlockWeight,
  formatBytes,
  formatConfirmations,
  formatConfirmationsWithBlock,
  formatDate,
  formatDifficulty,
  formatFeeRateSatPerVb,
  formatFiatPrice,
  formatLargeNumber,
  formatLnKey,
  formatMaskedFiat,
  formatMaskedNumber,
  formatMaskedSats,
  formatNostrCardDate,
  formatNpub,
  formatNumber,
  formatPageUrl,
  formatPercentualChange,
  formatSatsAsBtc,
  formatShortSats,
  formatShortPubkey,
  formatSpacedSatsAmount,
  formatTime,
  formatTimeFromNow,
  formatTimestamp,
  formatTxId,
  formatTxOutputToUtxo,
  getCurrencyUnitLabel,
  trimOnionAddress,
  truncate
}
