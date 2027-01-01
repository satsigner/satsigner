import { FlashList } from '@shopify/flash-list'
import { StyleSheet, View } from 'react-native'

import SSNostrUserSearchRow from '@/components/SSNostrUserSearchRow'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import {
  NOSTR_LIST_ITEM_GAP,
  NOSTR_LIST_PADDING_VERTICAL
} from '@/constants/nostr'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { NostrRecentUserSearch } from '@/types/models/Nostr'

type SSNostrRecentSearchesProps = {
  onClearAll: () => void
  onPress: (item: NostrRecentUserSearch) => void
  onRemove: (pubkey: string) => void
  privacyMode: boolean
  recents: NostrRecentUserSearch[]
}

function RecentSearchSeparator() {
  return <View style={styles.separator} />
}

function keyExtractor(item: NostrRecentUserSearch) {
  return item.pubkey
}

type RecentSearchRowItemProps = {
  item: NostrRecentUserSearch
  onPress: (item: NostrRecentUserSearch) => void
  onRemove: (pubkey: string) => void
  privacyMode: boolean
}

function RecentSearchRowItem({
  item,
  onPress,
  onRemove,
  privacyMode
}: RecentSearchRowItemProps) {
  function handlePress() {
    onPress(item)
  }

  function handleRemove() {
    onRemove(item.pubkey)
  }

  return (
    <SSNostrUserSearchRow
      displayName={item.displayName}
      nip05={item.nip05}
      picture={item.picture}
      privacyMode={privacyMode}
      pubkey={item.pubkey}
      onPress={handlePress}
      onRemove={handleRemove}
    />
  )
}

function SSNostrRecentSearches({
  onClearAll,
  onPress,
  onRemove,
  privacyMode,
  recents
}: SSNostrRecentSearchesProps) {
  if (recents.length === 0) {
    return (
      <SSVStack itemsCenter gap="xs" style={styles.emptyContainer}>
        <SSText color="muted" center>
          {t('nostrIdentity.search.emptyHint')}
        </SSText>
      </SSVStack>
    )
  }

  function renderItem({ item }: { item: NostrRecentUserSearch }) {
    return (
      <RecentSearchRowItem
        item={item}
        privacyMode={privacyMode}
        onPress={onPress}
        onRemove={onRemove}
      />
    )
  }

  return (
    <View style={styles.container}>
      <SSHStack justifyBetween style={styles.header}>
        <SSText size="xs" color="muted" uppercase>
          {t('nostrIdentity.search.recentTitle')}
        </SSText>
        <SSPressable onPress={onClearAll} hitSlop={8}>
          <SSText size="xs" color="muted">
            {t('nostrIdentity.search.clearAll')}
          </SSText>
        </SSPressable>
      </SSHStack>
      <View style={styles.list}>
        <FlashList
          data={recents}
          ItemSeparatorComponent={RecentSearchSeparator}
          keyboardShouldPersistTaps="handled"
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          showsVerticalScrollIndicator={false}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%'
  },
  emptyContainer: {
    paddingVertical: 48
  },
  header: {
    paddingBottom: 6,
    paddingTop: 4
  },
  list: {
    flex: 1,
    paddingVertical: NOSTR_LIST_PADDING_VERTICAL,
    width: '100%'
  },
  separator: {
    height: NOSTR_LIST_ITEM_GAP
  }
})

export default SSNostrRecentSearches
