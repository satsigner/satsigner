import { FlashList } from '@shopify/flash-list'
import type { FlashListRef } from '@shopify/flash-list'
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent
} from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import { AddressCard } from '@/components/SSAddressCard'
import SSPressable from '@/components/SSPressable'
import SSRadioButton from '@/components/SSRadioButton'
import SSSeparator from '@/components/SSSeparator'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useSettingsStore } from '@/store/settings'
import { Colors } from '@/styles'
import type { Address } from '@/types/models/Address'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import {
  analyzeAccountExposure,
  getActiveAddressExposureFilter,
  hasAddressExposureIssues
} from '@/utils/addressExposure'
import type { AddressExposureFilter } from '@/utils/addressExposure'
import {
  describeActiveAddressFilters,
  filterAddresses,
  getAddressTags
} from '@/utils/addressSearch'
import type {
  AddressKeychainFilter,
  AddressStatusFilter
} from '@/utils/addressSearch'
import { toggleTag } from '@/utils/transactionSearch'

// FlashList keeps the on-screen item anchored when results change, which
// pushes the list mid-scroll as filters widen. Results should start at the top.
const DISABLED_CONTENT_POSITION = { disabled: true }
const SCROLL_EVENT_THROTTLE_MS = 16

const KEYCHAIN_OPTIONS = [
  { keychain: undefined, labelKey: 'account.addressSearch.keychainAll' },
  { keychain: 'external', labelKey: 'account.addressSearch.keychainReceive' },
  { keychain: 'internal', labelKey: 'account.addressSearch.keychainChange' }
] as const satisfies {
  keychain: AddressKeychainFilter | undefined
  labelKey: string
}[]

const STATUS_OPTIONS = [
  { labelKey: 'account.addressSearch.statusAll', status: undefined },
  { labelKey: 'account.addressSearch.statusFunded', status: 'funded' },
  { labelKey: 'account.addressSearch.statusUsed', status: 'used' },
  { labelKey: 'account.addressSearch.statusUnused', status: 'unused' }
] as const satisfies {
  labelKey: string
  status: AddressStatusFilter | undefined
}[]

const EXPOSURE_OPTIONS = [
  { exposure: 'all', labelKey: 'account.addressSearch.exposureAll' },
  { exposure: 'exposed', labelKey: 'account.addressSearch.exposureExposed' },
  { exposure: 'reused', labelKey: 'account.addressSearch.exposureReused' }
] as const satisfies {
  exposure: AddressExposureFilter
  labelKey: string
}[]

function getAddressKey(address: Address) {
  return address.address
}

function AddressSeparator() {
  return <SSSeparator color="gradient" style={styles.separator} />
}

export default function AccountAddressSearchPage() {
  const router = useRouter()
  const { id } = useLocalSearchParams<AccountSearchParams>()
  const account = useAccountsStore((state) =>
    state.accounts.find((a) => a.id === id)
  )
  const [privacyMode, flagTaprootExposure] = useSettingsStore(
    useShallow((state) => [state.privacyMode, state.flagTaprootExposure])
  )

  const [query, setQuery] = useState('')
  const [keychain, setKeychain] = useState<AddressKeychainFilter>()
  const [status, setStatus] = useState<AddressStatusFilter>()
  const [exposure, setExposure] = useState<AddressExposureFilter>('all')
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const resultsListRef = useRef<FlashListRef<Address>>(null)
  const [filtersHeight, setFiltersHeight] = useState(0)
  const [isPastFilters, setIsPastFilters] = useState(false)

  if (!account || !id) {
    return <Redirect href="/" />
  }

  const isMultiAddressWatchOnly =
    account.keys.length > 1 && account.keys[0].creationType === 'importAddress'
  const exposureSummary = analyzeAccountExposure(account, {
    taprootExposed: flagTaprootExposure
  })
  const showExposureFilter = hasAddressExposureIssues(exposureSummary)
  const activeExposure = getActiveAddressExposureFilter(
    exposureSummary,
    exposure
  )
  const availableTags = getAddressTags(account.addresses)
  const activeFilters = {
    exposure: activeExposure,
    keychain: isMultiAddressWatchOnly ? undefined : keychain,
    query,
    status,
    tags: selectedTags
  }
  const results = filterAddresses(
    account.addresses,
    activeFilters,
    exposureSummary.byAddress
  )
  const filterSummary = describeActiveAddressFilters(activeFilters)
  const hasFilters = filterSummary.length > 0
  const showPinnedFilters = hasFilters && isPastFilters

  function handleFiltersLayout(event: LayoutChangeEvent) {
    setFiltersHeight(event.nativeEvent.layout.height)
  }

  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setIsPastFilters(event.nativeEvent.contentOffset.y > filtersHeight)
  }

  function handleClearAll() {
    setQuery('')
    setKeychain(undefined)
    setStatus(undefined)
    setExposure('all')
    setSelectedTags([])
    setIsPastFilters(false)
    resultsListRef.current?.scrollToOffset({ animated: false, offset: 0 })
  }

  function handleOpenAddress(address: string) {
    router.navigate(`/signer/bitcoin/account/${id}/address/${address}`)
  }

  function renderAddress({ item }: { item: Address }) {
    return (
      <SSPressable
        onPress={() => handleOpenAddress(item.address)}
        style={styles.cardWrap}
      >
        <AddressCard
          address={item}
          exposureRisk={exposureSummary.byAddress.get(item.address)?.risk}
          privacyMode={privacyMode}
        />
      </SSPressable>
    )
  }

  const filters = (
    <View onLayout={handleFiltersLayout}>
      <SSVStack gap="md" style={styles.filters}>
        <SSTextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('account.addressSearch.placeholder')}
          autoCapitalize="none"
          autoCorrect={false}
        />

        {isMultiAddressWatchOnly ? null : (
          <SSHStack gap="xs">
            {KEYCHAIN_OPTIONS.map((option) => (
              <SSRadioButton
                key={option.labelKey}
                variant="outline"
                label={t(option.labelKey)}
                selected={keychain === option.keychain}
                onPress={() => setKeychain(option.keychain)}
                style={styles.filterButton}
              />
            ))}
          </SSHStack>
        )}

        <SSHStack gap="xs">
          {STATUS_OPTIONS.map((option) => (
            <SSRadioButton
              key={option.labelKey}
              variant="outline"
              label={t(option.labelKey)}
              selected={status === option.status}
              onPress={() => setStatus(option.status)}
              style={styles.filterButton}
            />
          ))}
        </SSHStack>

        {showExposureFilter ? (
          <SSVStack gap="xs">
            <SSText color="muted" size="xs" uppercase>
              {t('account.addressSearch.exposureTitle')}
            </SSText>
            <SSHStack gap="xs">
              {EXPOSURE_OPTIONS.map((option) => (
                <SSRadioButton
                  key={option.labelKey}
                  variant="outline"
                  label={t(option.labelKey)}
                  selected={activeExposure === option.exposure}
                  onPress={() => setExposure(option.exposure)}
                  style={styles.filterButton}
                />
              ))}
            </SSHStack>
          </SSVStack>
        ) : null}

        {availableTags.length > 0 ? (
          <SSVStack gap="xs">
            <SSText color="muted" size="xs" uppercase>
              {t('account.addressSearch.tags')}
            </SSText>
            <SSHStack gap="xs" style={styles.wrap}>
              {availableTags.map((tag) => (
                <SSPressable
                  key={tag}
                  onPress={() =>
                    setSelectedTags((tags) => toggleTag(tags, tag))
                  }
                  style={[
                    styles.tagChip,
                    selectedTags.includes(tag) && styles.tagChipSelected
                  ]}
                >
                  <SSText
                    size="xs"
                    uppercase
                    color={selectedTags.includes(tag) ? 'white' : 'muted'}
                  >
                    {`#${tag}`}
                  </SSText>
                </SSPressable>
              ))}
            </SSHStack>
          </SSVStack>
        ) : null}

        <SSHStack justifyBetween style={styles.summary}>
          <SSText color="muted" size="sm">
            {t('account.addressSearch.results', { count: results.length })}
          </SSText>
          {hasFilters ? (
            <SSText size="sm" onPress={handleClearAll}>
              {t('account.addressSearch.clearAll')}
            </SSText>
          ) : null}
        </SSHStack>
      </SSVStack>
    </View>
  )

  return (
    <SSMainLayout style={styles.layout}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('account.addressSearch.title')}</SSText>
          )
        }}
      />
      <View style={styles.listWrap}>
        <FlashList
          ref={resultsListRef}
          onScroll={handleScroll}
          scrollEventThrottle={SCROLL_EVENT_THROTTLE_MS}
          data={results}
          renderItem={renderAddress}
          keyExtractor={getAddressKey}
          ItemSeparatorComponent={AddressSeparator}
          ListHeaderComponent={filters}
          maintainVisibleContentPosition={DISABLED_CONTENT_POSITION}
          ListEmptyComponent={
            <SSText color="muted" center style={styles.empty}>
              {t('account.addressSearch.empty')}
            </SSText>
          }
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        />
        {showPinnedFilters ? (
          <SSHStack gap="sm" justifyBetween style={styles.pinnedFilters}>
            <SSText size="sm" numberOfLines={1} style={styles.pinnedSummary}>
              {filterSummary.join(' · ')}
            </SSText>
            <SSText size="sm" onPress={handleClearAll}>
              {t('account.addressSearch.clear')}
            </SSText>
          </SSHStack>
        ) : null}
      </View>
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  cardWrap: { paddingVertical: 10 },
  empty: { paddingTop: 40 },
  filterButton: { flex: 1 },
  filters: { paddingBottom: 12 },
  layout: { paddingBottom: 0 },
  listWrap: { flex: 1 },
  pinnedFilters: {
    alignItems: 'center',
    backgroundColor: Colors.gray[950],
    borderBottomColor: Colors.gray[800],
    borderBottomWidth: 1,
    left: 0,
    paddingVertical: 10,
    position: 'absolute',
    right: 0,
    top: 0
  },
  pinnedSummary: { flex: 1 },
  separator: { marginVertical: 2 },
  summary: {
    borderBottomColor: Colors.gray[900],
    borderBottomWidth: 1,
    paddingBottom: 8
  },
  tagChip: {
    borderColor: Colors.gray[700],
    borderRadius: 4,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  tagChipSelected: {
    backgroundColor: Colors.gray[700]
  },
  wrap: { flexWrap: 'wrap' }
})
