import { t } from '@/locales'
import type { Account } from '@/types/models/Account'
import type { Address } from '@/types/models/Address'
import { matchesAddressExposureFilter } from '@/utils/addressExposure'
import type {
  AddressExposureAnalysis,
  AddressExposureFilter
} from '@/utils/addressExposure'
import { getAddressDerivationPath } from '@/utils/bitcoin'
import { parseLabel } from '@/utils/parse'
import {
  describeQueryAndTags,
  getSortedUniqueTags
} from '@/utils/searchFilters'
import { sortAddressesByIndex } from '@/utils/sort'

type AddressKeychainFilter = NonNullable<Address['keychain']>
type AddressStatusFilter = 'funded' | 'used' | 'unused'

type AddressSearchFilters = {
  exposure?: AddressExposureFilter
  keychain?: AddressKeychainFilter
  query: string
  status?: AddressStatusFilter
  tags: string[]
}

type ExposureByAddress = ReadonlyMap<string, AddressExposureAnalysis>

const NO_EXPOSURE: ExposureByAddress = new Map()
const INDEX_QUERY_PATTERN = /^\d+$/
const PATH_SEPARATOR = '/'

function getTagsOf(address: Address) {
  return parseLabel(address.label ?? '').tags
}

function getAddressTags(addresses: Address[]) {
  return getSortedUniqueTags(addresses.flatMap((address) => getTagsOf(address)))
}

function getSearchableAddresses(account: Account) {
  return account.addresses.map((address) => ({
    ...address,
    derivationPath: getAddressDerivationPath(account, address)
  }))
}

function isAddressFunded(address: Address) {
  return (
    address.summary.balance > 0 ||
    address.summary.satsInMempool > 0 ||
    address.summary.utxos > 0
  )
}

function isAddressUsed(address: Address) {
  return address.summary.transactions > 0 || isAddressFunded(address)
}

function matchesLabel(address: Address, needle: string) {
  return parseLabel(address.label ?? '')
    .label.toLowerCase()
    .includes(needle)
}

// Digits appear in nearly every address and derivation path, so a digits-only
// query looks up an index, and a path query needs a path separator.
function matchesLocation(address: Address, needle: string) {
  if (INDEX_QUERY_PATTERN.test(needle)) {
    return address.index !== undefined && String(address.index) === needle
  }
  if (needle.includes(PATH_SEPARATOR)) {
    return address.derivationPath?.toLowerCase().includes(needle) ?? false
  }
  return address.address.toLowerCase().includes(needle)
}

function matchesQuery(address: Address, query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return true
  }
  return matchesLabel(address, needle) || matchesLocation(address, needle)
}

function matchesKeychain(address: Address, keychain?: AddressKeychainFilter) {
  return !keychain || address.keychain === keychain
}

function matchesStatus(address: Address, status?: AddressStatusFilter) {
  if (!status) {
    return true
  }
  if (status === 'funded') {
    return isAddressFunded(address)
  }
  if (status === 'used') {
    return isAddressUsed(address)
  }
  return !isAddressUsed(address)
}

function matchesTags(address: Address, tags: string[]) {
  if (tags.length === 0) {
    return true
  }
  const addressTags = getTagsOf(address)
  return tags.every((tag) => addressTags.includes(tag))
}

function matchesExposure(
  address: Address,
  exposure: AddressExposureFilter | undefined,
  exposureByAddress: ExposureByAddress
) {
  if (!exposure || exposure === 'all') {
    return true
  }
  return matchesAddressExposureFilter(
    exposureByAddress.get(address.address),
    exposure
  )
}

function filterAddresses(
  addresses: Address[],
  { exposure, keychain, query, status, tags }: AddressSearchFilters,
  exposureByAddress = NO_EXPOSURE
) {
  const matches = addresses.filter(
    (address) =>
      matchesKeychain(address, keychain) &&
      matchesStatus(address, status) &&
      matchesExposure(address, exposure, exposureByAddress) &&
      matchesQuery(address, query) &&
      matchesTags(address, tags)
  )
  return sortAddressesByIndex(matches, 'asc')
}

const KEYCHAIN_SUMMARY_KEYS = {
  external: 'account.addressSearch.keychainReceive',
  internal: 'account.addressSearch.keychainChange'
} as const

const STATUS_SUMMARY_KEYS = {
  funded: 'account.addressSearch.statusFunded',
  unused: 'account.addressSearch.statusUnused',
  used: 'account.addressSearch.statusUsed'
} as const

const EXPOSURE_SUMMARY_KEYS = {
  exposed: 'address.exposure.filter.exposed',
  reused: 'address.exposure.filter.reused'
} as const

function describeActiveAddressFilters({
  exposure,
  keychain,
  query,
  status,
  tags
}: AddressSearchFilters) {
  return [
    keychain ? t(KEYCHAIN_SUMMARY_KEYS[keychain]) : undefined,
    status ? t(STATUS_SUMMARY_KEYS[status]) : undefined,
    exposure && exposure !== 'all'
      ? t(EXPOSURE_SUMMARY_KEYS[exposure])
      : undefined,
    ...describeQueryAndTags(query, tags)
  ].filter((part) => part !== undefined)
}

export {
  describeActiveAddressFilters,
  filterAddresses,
  getAddressTags,
  getSearchableAddresses
}
export type { AddressKeychainFilter, AddressSearchFilters, AddressStatusFilter }
