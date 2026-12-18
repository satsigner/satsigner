import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet } from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import { AddressCard } from '@/components/SSAddressCard'
import SSPressable from '@/components/SSPressable'
import SSRadioButton from '@/components/SSRadioButton'
import SSSearchResultsList from '@/components/SSSearchResultsList'
import SSSearchTagFilter from '@/components/SSSearchTagFilter'
import SSSeparator from '@/components/SSSeparator'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useSettingsStore } from '@/store/settings'
import type { Address } from '@/types/models/Address'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { isImportedAddressAccount } from '@/utils/account'
import {
  analyzeAccountExposure,
  getActiveAddressExposureFilter,
  hasAddressExposureIssues
} from '@/utils/addressExposure'
import type { AddressExposureFilter } from '@/utils/addressExposure'
import {
  describeActiveAddressFilters,
  filterAddresses,
  getAddressTags,
  getSearchableAddresses
} from '@/utils/addressSearch'
import type {
  AddressKeychainFilter,
  AddressStatusFilter
} from '@/utils/addressSearch'
import { toggleTag } from '@/utils/searchFilters'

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
  { exposure: 'all', labelKey: 'address.exposure.filter.all' },
  { exposure: 'exposed', labelKey: 'address.exposure.filter.exposed' },
  { exposure: 'reused', labelKey: 'address.exposure.filter.reused' }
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

  if (!account || !id) {
    return <Redirect href="/" />
  }

  const isImportedAddress = isImportedAddressAccount(account)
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
    keychain: isImportedAddress ? undefined : keychain,
    query,
    status,
    tags: selectedTags
  }
  const results = filterAddresses(
    getSearchableAddresses(account),
    activeFilters,
    exposureSummary.byAddress
  )
  const filterSummary = describeActiveAddressFilters(activeFilters)

  function handleToggleTag(tag: string) {
    setSelectedTags((tags) => toggleTag(tags, tag))
  }

  function handleClearAll() {
    setQuery('')
    setKeychain(undefined)
    setStatus(undefined)
    setExposure('all')
    setSelectedTags([])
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
    <>
      <SSTextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t('account.addressSearch.placeholder')}
        autoCapitalize="none"
        autoCorrect={false}
      />

      {isImportedAddress ? null : (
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

      <SSSearchTagFilter
        tags={availableTags}
        selectedTags={selectedTags}
        onToggle={handleToggleTag}
      />
    </>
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
      <SSSearchResultsList
        data={results}
        renderItem={renderAddress}
        keyExtractor={getAddressKey}
        ItemSeparatorComponent={AddressSeparator}
        filters={filters}
        filterSummary={filterSummary}
        resultsLabel={t('account.addressSearch.results', {
          count: results.length
        })}
        emptyLabel={t('account.addressSearch.empty')}
        onClearAll={handleClearAll}
      />
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  cardWrap: { paddingVertical: 10 },
  filterButton: { flex: 1 },
  layout: { paddingBottom: 0 },
  separator: { marginVertical: 2 }
})
