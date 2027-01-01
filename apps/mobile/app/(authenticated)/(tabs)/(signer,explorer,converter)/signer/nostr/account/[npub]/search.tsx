import { FlashList } from '@shopify/flash-list'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { nip19 } from 'nostr-tools'
import { useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import SSNostrRecentSearches from '@/components/SSNostrRecentSearches'
import SSNostrUserSearchRow from '@/components/SSNostrUserSearchRow'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import {
  NOSTR_LIST_ITEM_GAP,
  NOSTR_LIST_PADDING_VERTICAL
} from '@/constants/nostr'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useNostrUserSearch } from '@/hooks/useNostrUserSearch'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { useNostrSearchStore } from '@/store/nostrSearch'
import { Colors } from '@/styles'
import type {
  NostrRecentUserSearch,
  NostrUserSearchResult
} from '@/types/models/Nostr'
import { getNostrIdentityRelays } from '@/utils/nostrContacts'
import { nostrAuthorProfileHref } from '@/utils/nostrNavigation'

const EMPTY_RECENTS: NostrRecentUserSearch[] = []

type SearchParams = {
  npub: string
  q?: string
}

function SearchResultSeparator() {
  return <View style={styles.separator} />
}

function resultKeyExtractor(item: NostrUserSearchResult) {
  return item.pubkey
}

type SearchResultItemProps = {
  item: NostrUserSearchResult
  onPress: (item: NostrUserSearchResult) => void
  privacyMode: boolean
}

function SearchResultItem({
  item,
  onPress,
  privacyMode
}: SearchResultItemProps) {
  function handlePress() {
    onPress(item)
  }

  return (
    <SSNostrUserSearchRow
      displayName={item.profile?.displayName}
      mutualFollowCount={item.mutualFollowCount}
      nip05={item.profile?.nip05}
      picture={item.profile?.picture}
      privacyMode={privacyMode}
      pubkey={item.pubkey}
      wotHop={item.wotHop}
      onPress={handlePress}
    />
  )
}

export default function NostrUserSearch() {
  const router = useRouter()
  const { npub, q } = useLocalSearchParams<SearchParams>()
  const { privacyMode } = useDisplayPreferences()

  const identity = useNostrIdentityStore((state) =>
    state.identities.find((i) => i.npub === npub)
  )
  const storeRelays = useNostrIdentityStore((state) => state.relays)

  const recents = useNostrSearchStore(
    (state) => state.recentUsersByNpub[npub ?? ''] ?? EMPTY_RECENTS
  )
  const addRecentUser = useNostrSearchStore((state) => state.addRecentUser)
  const removeRecentUser = useNostrSearchStore(
    (state) => state.removeRecentUser
  )
  const clearRecentUsers = useNostrSearchStore(
    (state) => state.clearRecentUsers
  )

  const [query, setQuery] = useState(q ?? '')
  const trimmedQuery = query.trim()

  const effectiveRelays = identity
    ? getNostrIdentityRelays(identity.relays, storeRelays)
    : []

  const { isSearchingRelays, relayError, results } = useNostrUserSearch({
    npub: npub ?? '',
    query,
    relays: effectiveRelays
  })

  function openProfile(
    pubkey: string,
    profile?: { displayName?: string; nip05?: string; picture?: string }
  ) {
    if (!npub) {
      return
    }
    addRecentUser(npub, {
      displayName: profile?.displayName,
      nip05: profile?.nip05,
      picture: profile?.picture,
      pubkey
    })
    const targetNpub = nip19.npubEncode(pubkey)
    router.navigate(nostrAuthorProfileHref(npub, targetNpub))
  }

  function handleResultPress(item: NostrUserSearchResult) {
    openProfile(item.pubkey, item.profile ?? undefined)
  }

  function handleRecentPress(item: NostrRecentUserSearch) {
    openProfile(item.pubkey, item)
  }

  function handleRemoveRecent(pubkey: string) {
    if (!npub) {
      return
    }
    removeRecentUser(npub, pubkey)
  }

  function handleClearRecents() {
    if (!npub) {
      return
    }
    clearRecentUsers(npub)
  }

  function renderResult({ item }: { item: NostrUserSearchResult }) {
    return (
      <SearchResultItem
        item={item}
        privacyMode={privacyMode}
        onPress={handleResultPress}
      />
    )
  }

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('nostrIdentity.search.title')}</SSText>
          )
        }}
      />
      <SSVStack gap="md" style={styles.container}>
        <SSTextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('nostrIdentity.search.placeholder')}
          align="left"
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus={!q}
        />

        {trimmedQuery ? (
          <View style={styles.listContainer}>
            {isSearchingRelays ? (
              <SSHStack gap="xs" style={styles.statusRow}>
                <ActivityIndicator size="small" color={Colors.gray[300]} />
                <SSText size="xs" color="muted">
                  {t('nostrIdentity.search.searching')}
                </SSText>
              </SSHStack>
            ) : null}

            {results.length > 0 ? (
              <View style={styles.list}>
                <FlashList
                  data={results}
                  ItemSeparatorComponent={SearchResultSeparator}
                  keyboardShouldPersistTaps="handled"
                  keyExtractor={resultKeyExtractor}
                  renderItem={renderResult}
                  showsVerticalScrollIndicator={false}
                />
              </View>
            ) : isSearchingRelays ? null : (
              <SSVStack itemsCenter gap="xs" style={styles.emptyContainer}>
                <SSText color="muted" center>
                  {relayError
                    ? t('nostrIdentity.search.relayError')
                    : t('nostrIdentity.search.noResults')}
                </SSText>
              </SSVStack>
            )}
          </View>
        ) : (
          <SSNostrRecentSearches
            recents={recents}
            privacyMode={privacyMode}
            onPress={handleRecentPress}
            onRemove={handleRemoveRecent}
            onClearAll={handleClearRecents}
          />
        )}
      </SSVStack>
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingBottom: 16
  },
  emptyContainer: {
    paddingVertical: 48
  },
  list: {
    flex: 1,
    paddingVertical: NOSTR_LIST_PADDING_VERTICAL,
    width: '100%'
  },
  listContainer: {
    flex: 1,
    width: '100%'
  },
  separator: {
    height: NOSTR_LIST_ITEM_GAP
  },
  statusRow: {
    paddingBottom: 6
  }
})
