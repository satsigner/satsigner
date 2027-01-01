import { BITCOIN_URI_AMOUNT_PATTERN, BITCOIN_URI_SCHEME } from '@/constants/btc'
import { EXTENDED_PUBKEY_PATTERN } from '@/constants/descriptor'
import { t } from '@/locales'
import type { Account, Key } from '@/types/models/Account'
import type { Address } from '@/types/models/Address'
import type { Output } from '@/types/models/Output'

import { getUtxoOutpoint } from './outpoint'

type AccountAddressesSource = Pick<
  Account,
  'addresses' | 'transactions' | 'utxos'
> & {
  keys: Pick<Key, 'scriptVersion'>[]
}

function parseAccountAddressesDetails({
  addresses,
  transactions,
  utxos,
  keys: {
    0: { scriptVersion }
  }
}: AccountAddressesSource): Account['addresses'] {
  const labelsBackup: Record<string, string> = {}

  for (const addr of addresses) {
    labelsBackup[addr.address] = addr.label
  }

  const addressesDetailed = addresses.map(
    (addr): Address => ({
      ...addr,
      scriptVersion,
      summary: {
        balance: 0,
        satsInMempool: 0,
        transactions: 0,
        utxos: 0
      },
      transactions: [],
      utxos: []
    })
  )

  const addrDictionary: Record<string, number> = {}

  const txDictionary: Record<string, number> = {}

  for (let i = 0; i < addressesDetailed.length; i += 1) {
    addrDictionary[addressesDetailed[i].address] = i
  }

  for (let i = 0; i < transactions.length; i += 1) {
    txDictionary[transactions[i].id] = i
  }

  for (const tx of transactions) {
    for (const output of tx.vout) {
      if (addrDictionary[output.address] === undefined) {
        continue
      }
      const index = addrDictionary[output.address]
      if (addressesDetailed[index].transactions.includes(tx.id)) {
        continue
      }
      addressesDetailed[index].summary.transactions += 1
      addressesDetailed[index].transactions.push(tx.id)
    }

    for (const input of tx.vin) {
      const prevTxId = input.previousOutput.txid

      if (txDictionary[prevTxId] === undefined) {
        continue
      }

      const prevTxIndex = txDictionary[prevTxId]
      const { vout } = input.previousOutput
      const prevTx = transactions[prevTxIndex]

      if (prevTx.vout[vout] === undefined) {
        continue
      }

      const prevTxAddr = prevTx.vout[vout].address

      if (addrDictionary[prevTxAddr] === undefined) {
        continue
      }

      const index = addrDictionary[prevTxAddr]

      if (addressesDetailed[index].transactions.includes(tx.id)) {
        continue
      }

      addressesDetailed[index].summary.transactions += 1
      addressesDetailed[index].transactions.push(tx.id)
    }
  }

  const unconfirmedTxids = new Set(
    transactions.filter((tx) => !tx.blockHeight).map((tx) => tx.id)
  )

  for (const utxo of utxos) {
    if (!utxo.addressTo || addrDictionary[utxo.addressTo] === undefined) {
      continue
    }
    const index = addrDictionary[utxo.addressTo]
    const total = unconfirmedTxids.has(utxo.txid) ? 'satsInMempool' : 'balance'
    addressesDetailed[index].summary.utxos += 1
    addressesDetailed[index].summary[total] += utxo.value
    addressesDetailed[index].utxos.push(getUtxoOutpoint(utxo))
  }

  for (const addr of addressesDetailed) {
    addr.label = labelsBackup[addr.address] || ''
  }

  return addressesDetailed
}

function findDescriptorAddress(descriptor = '') {
  return descriptor.match(/^addr\(([a-z0-9]+)\)$/i)?.[1]
}

function parseAddressDescriptorToAddress(descriptor: string | undefined) {
  if (!descriptor || typeof descriptor !== 'string') {
    throw new Error(
      `Invalid address descriptor: expected string, got ${typeof descriptor}`
    )
  }

  const address = findDescriptorAddress(descriptor)
  if (!address) {
    throw new Error(
      `Invalid address descriptor format: "${descriptor}". Expected format: addr(address)`
    )
  }

  return address
}

function parseLabel(rawLabel: string) {
  const matches = rawLabel.match(/#\w+/g)
  if (!matches) {
    return { label: rawLabel, tags: [] }
  }

  const tags = [...new Set(matches.map((match) => match.replace('#', '')))]
  const label = rawLabel.replace(/#.*/, '').trim()
  return { label, tags }
}

const CHANGE_OR_DECOY_PREFIX = /^\[(?:change|decoy)\]/i

/**
 * Normalizes UTXO label for display; fixes broken "Change for %{txlabel}"
 * interpolation and collapses legacy repeated "[change], [change]" labels.
 */
function normalizeUtxoLabelForDisplay(rawLabel: string): string {
  const { label, tags } = parseLabel(rawLabel || '')
  if (label.includes('[missing') && label.includes('txlabel')) {
    return t('sign.changeAddressLabelDefault')
  }
  const trimmed = label.trim()
  if (trimmed.includes(',')) {
    const parts = trimmed
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
    if (
      parts.length > 1 &&
      parts.every((part) => CHANGE_OR_DECOY_PREFIX.test(part))
    ) {
      const seen = new Set<string>()
      const unique: string[] = []
      for (const part of parts) {
        const key = part.toLowerCase()
        if (!seen.has(key)) {
          seen.add(key)
          unique.push(part)
        }
      }
      return parseLabelTags(unique.join(', '), tags)
    }
  }
  // Include tags so tag-only labels (e.g. "#alpha") are visible, not "No label".
  return parseLabelTags(trimmed, tags)
}

// Appends to the raw text: parseLabel drops everything after the first "#",
// so rebuilding from it would lose text like "Invoice #12 from Bob".
function addLabelTag(rawLabel: string, tag: string) {
  if (parseLabel(rawLabel).tags.includes(tag)) {
    return rawLabel
  }
  const trimmedLabel = rawLabel.trim()
  return trimmedLabel ? `${trimmedLabel} #${tag}` : `#${tag}`
}

function parseLabelTags(label: string, tags: string[]) {
  const trimmedLabel = label.trim()
  if (tags.length === 0) {
    return trimmedLabel
  }
  const labelTagSeparator = label.length === 0 ? '' : ' '
  return trimmedLabel + labelTagSeparator + tags.map((t) => '#' + t).join(' ')
}

function parseTXOutputs(input: string): Omit<Output, 'localId'>[] {
  const entries = input
    .split(',')
    .map((str) => str.trim())
    .filter(Boolean)

  return entries.map((entry) => {
    const [address, query] = entry.split('?')
    const params = new URLSearchParams(query)

    const amount = params.get('amount')
    const label = params.get('label')

    return {
      amount: amount ? Number(amount) : 0,
      label: label
        ? label.replaceAll(/(^["“]|["”]$)/g, '')
        : t('common.noLabel'),
      to: address
    }
  })
}

const INLINE_WHITESPACE = /[^\S\n]+/g
const ZERO_WIDTH_CHARACTERS = /[\u200B-\u200D\uFEFF]/g
const CONTROL_CHARACTERS_EXCEPT_NEWLINE =
  // oxlint-disable-next-line no-control-regex
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g

function normalizeDescriptorForParsing(descriptor: string): string {
  return descriptor
    .normalize('NFC')
    .replaceAll(ZERO_WIDTH_CHARACTERS, '')
    .trim()
}

function isSortedMultiDescriptor(descriptor: string): boolean {
  return (
    /\bwsh\s*\(\s*sortedmulti\b/i.test(descriptor) ||
    /\btr\s*\(\s*sortedmulti\b/i.test(descriptor)
  )
}

/** BIP32 / slip132-style extended public keys (case-insensitive prefix). */
function extractSortedDescriptorXpubs(descriptor: string): string[] {
  const re = new RegExp(EXTENDED_PUBKEY_PATTERN, 'gi')
  const found = [...descriptor.matchAll(re)].map((m) => m[0])
  return [...new Set(found)].toSorted()
}

function parseMultisigDescriptor(descriptor: string) {
  const keyPathMatches = descriptor.match(
    /\[([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\]/g
  )
  if (!keyPathMatches || keyPathMatches.length === 0) {
    throw new Error('Invalid multisig descriptor format')
  }

  const firstMatch = keyPathMatches[0].match(
    /\[([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\]/
  )
  if (!firstMatch) {
    throw new Error('Invalid multisig key path format')
  }

  const [purpose, coinType, accountIndex, keyType] = firstMatch.slice(2)
  const hardenedPath = `m/${purpose.replace("'", 'h')}/${coinType.replace(
    "'",
    'h'
  )}/${accountIndex.replace("'", 'h')}/${keyType.replace("'", 'h')}`

  const xpubs = extractSortedDescriptorXpubs(descriptor)

  return { hardenedPath, xpubs }
}

function normalizePathSegment(segment: string): string {
  return segment.replaceAll(/['H]/g, 'h')
}

/**
 * Singlesig origin: BIP84/86 `[fp/84'/0'/0']` or Electrum `[fp/0']` / `[fp]`.
 */
function parseSinglesigDescriptor(descriptor: string) {
  const match = descriptor.match(/\[([0-9a-fA-F]+)((?:\/[0-9]+[hH']?)*)\]/i)
  if (!match) {
    throw new Error('Invalid singlesig descriptor format')
  }

  const pathPart = match[2] ?? ''
  const segments = pathPart.split('/').filter(Boolean).map(normalizePathSegment)
  const hardenedPath = segments.length === 0 ? 'm' : `m/${segments.join('/')}`

  const xpubs = extractSortedDescriptorXpubs(descriptor)

  return { hardenedPath, xpubs }
}

/** Strips spaces and invisible characters that NFC tags add to their text. */
export function sanitizeScannedText(text: string) {
  return text
    .replaceAll(INLINE_WHITESPACE, '')
    .replaceAll(ZERO_WIDTH_CHARACTERS, '')
    .replaceAll(CONTROL_CHARACTERS_EXCEPT_NEWLINE, '')
    .normalize('NFKC')
    .trim()
}

export function parseDescriptor(descriptor: string) {
  const d = normalizeDescriptorForParsing(descriptor)
  if (isSortedMultiDescriptor(d)) {
    return parseMultisigDescriptor(d)
  }
  return parseSinglesigDescriptor(d)
}

function hasBitcoinPrefix(text: string): boolean {
  return text.toLowerCase().startsWith(BITCOIN_URI_SCHEME)
}

function stripBitcoinPrefix(text: string): string {
  return hasBitcoinPrefix(text) ? text.slice(BITCOIN_URI_SCHEME.length) : text
}

function ensureBitcoinPrefix(text: string): string {
  const trimmed = text.trim()
  return hasBitcoinPrefix(trimmed) ? trimmed : `${BITCOIN_URI_SCHEME}${trimmed}`
}

/** Resolves an explorer `[address]` route param, stripping any `bitcoin:` URI wrapper. */
function resolveExplorerAddressParam(
  address: string | string[] | undefined
): string | null {
  const raw = Array.isArray(address) ? address[0] : address
  if (!raw) {
    return null
  }
  try {
    const decoded = decodeURIComponent(raw).trim()
    const stripped = stripBitcoinPrefix(decoded)
    const parsed = parseUriParameters(stripped)
    return (parsed?.address ?? stripped).trim() || null
  } catch {
    const stripped = stripBitcoinPrefix(raw.trim())
    const parsed = parseUriParameters(stripped)
    return (parsed?.address ?? stripped).trim() || null
  }
}

type ParsedUriParams = {
  address: string
  amount?: number
  label?: string
  /** Payjoin endpoint URL when present (decoded, :// preserved). */
  pj?: string
  /** Output substitution flag from BIP78/BIP77. */
  pjos?: 0 | 1
}

function isMalformedUriComponent(component: string) {
  try {
    decodeURIComponent(component)
    return false
  } catch {
    return true
  }
}

function getUriQueryParts(uri: string) {
  const queryStart = uri.indexOf('?')
  return queryStart === -1 ? [] : uri.slice(queryStart + 1).split('&')
}

function getUriQueryKey(part: string) {
  const separator = part.indexOf('=')
  return (separator === -1 ? part : part.slice(0, separator)).toLowerCase()
}

/** BIP21 keys are case-insensitive: a QR code may upper-case the whole URI. */
function parseUriAmount(uri: string) {
  const amounts = getUriQueryParts(uri).filter(
    (part) => getUriQueryKey(part) === 'amount'
  )
  if (amounts.length !== 1) {
    return undefined
  }
  const amount = amounts[0].slice(amounts[0].indexOf('=') + 1)
  return BITCOIN_URI_AMOUNT_PATTERN.test(amount) ? Number(amount) : undefined
}

/**
 * The amount in BTC of a bitcoin URI, or undefined when it is missing,
 * repeated or not a plain decimal: a lenient read of "0.001xyz" or "1e-3"
 * would ask for an amount the payee never wrote.
 */
function readBitcoinUriAmount(uri: string) {
  return parseUriAmount(uri.trim())
}

/** BIP21: a parameter starting with "req-" must be understood to pay. */
function hasRequiredUriParam(uri: string) {
  return getUriQueryParts(uri).some((part) => {
    const key = getUriQueryKey(part)
    const decodedKey = isMalformedUriComponent(key)
      ? key
      : decodeURIComponent(key)
    return decodedKey.startsWith('req-')
  })
}

/**
 * A label with broken percent-encoding: decoding it leniently would show text
 * the payee never wrote, so it is dropped instead.
 */
function hasMalformedUriLabel(uri: string) {
  return getUriQueryParts(uri).some(
    (part) =>
      getUriQueryKey(part) === 'label' &&
      isMalformedUriComponent(part.slice(part.indexOf('=') + 1))
  )
}

function hasMalformedUriEncoding(uri: string) {
  return getUriQueryParts(uri).some(isMalformedUriComponent)
}

/**
 * Parses URI parameters from a bitcoin address string (without the "bitcoin:" prefix)
 * Returns null if the format is invalid
 */
function parseUriParameters(content: string): ParsedUriParams | null {
  const uriMatch = content.match(/^([^?]+)(\?.*)?$/)
  if (!uriMatch) {
    return null
  }

  const [, addressPart, queryString] = uriMatch

  if (!queryString) {
    return { address: addressPart }
  }

  const rawQuery = queryString.slice(1)
  const params = new URLSearchParams(rawQuery)
  const labelParam = params.get('label')

  // Extract pj without URLSearchParams mutating :// encoding.
  let pj: string | undefined
  let pjos: 0 | 1 | undefined
  for (const part of rawQuery.split('&')) {
    const eq = part.indexOf('=')
    if (eq === -1) {
      continue
    }
    const key = part.slice(0, eq).toLowerCase()
    const value = part.slice(eq + 1)
    if (key === 'pj' && value) {
      try {
        pj = decodeURIComponent(value)
      } catch {
        pj = value
      }
    }
    if (key === 'pjos') {
      if (value === '0') {
        pjos = 0
      } else if (value === '1') {
        pjos = 1
      }
    }
  }

  return {
    address: addressPart,
    amount: parseUriAmount(content),
    label:
      labelParam && !hasMalformedUriLabel(content) ? labelParam : undefined,
    ...(pj ? { pj } : {}),
    ...(pjos !== undefined ? { pjos } : {})
  }
}

export {
  ensureBitcoinPrefix,
  findDescriptorAddress,
  hasBitcoinPrefix,
  hasMalformedUriEncoding,
  hasRequiredUriParam,
  isMalformedUriComponent,
  parseAccountAddressesDetails,
  parseAddressDescriptorToAddress,
  addLabelTag,
  parseLabel,
  parseLabelTags,
  parseTXOutputs,
  parseUriParameters,
  readBitcoinUriAmount,
  resolveExplorerAddressParam,
  stripBitcoinPrefix
}
export { normalizeUtxoLabelForDisplay }

export type { ParsedUriParams }
