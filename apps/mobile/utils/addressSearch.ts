import { t } from '@/locales'
import type { Address } from '@/types/models/Address'
import { matchesAddressExposureFilter } from '@/utils/addressExposure'
import type {
  AddressExposureAnalysis,
  AddressExposureFilter
} from '@/utils/addressExposure'
import { parseLabel } from '@/utils/parse'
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

function getTagsOf(address: Address) {
  return parseLabel(address.label ?? '').tags
}

function getAddressTags(addresses: Address[]) {
  const tags = addresses.flatMap((address) => getTagsOf(address))
  return [...new Set(tags)].toSorted((a, b) => a.localeCompare(b))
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

function matchesQuery(address: Address, query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return true
  }
  const { label } = parseLabel(address.label ?? '')
  return (
    label.toLowerCase().includes(needle) ||
    address.address.toLowerCase().includes(needle) ||
    (address.derivationPath?.toLowerCase().includes(needle) ?? false) ||
    (address.index !== undefined && String(address.index) === needle)
  )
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
  exposed: 'account.addressSearch.exposureExposed',
  reused: 'account.addressSearch.exposureReused'
} as const

function describeActiveAddressFilters({
  exposure,
  keychain,
  query,
  status,
  tags
}: AddressSearchFilters) {
  const trimmedQuery = query.trim()
  return [
    keychain ? t(KEYCHAIN_SUMMARY_KEYS[keychain]) : undefined,
    status ? t(STATUS_SUMMARY_KEYS[status]) : undefined,
    exposure && exposure !== 'all'
      ? t(EXPOSURE_SUMMARY_KEYS[exposure])
      : undefined,
    trimmedQuery ? `"${trimmedQuery}"` : undefined,
    ...tags.map((tag) => `#${tag}`)
  ].filter((part) => part !== undefined)
}

export { describeActiveAddressFilters, filterAddresses, getAddressTags }
export type { AddressKeychainFilter, AddressSearchFilters, AddressStatusFilter }
