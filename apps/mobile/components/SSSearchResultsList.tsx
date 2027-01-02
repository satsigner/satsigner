import { FlashList } from '@shopify/flash-list'
import type {
  FlashListProps,
  FlashListRef,
  ListRenderItem
} from '@shopify/flash-list'
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent
} from 'react-native'

import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'

// FlashList keeps the on-screen item anchored when results change, which
// pushes the list mid-scroll as filters widen. Results should start at the top.
const DISABLED_CONTENT_POSITION = { disabled: true }
const SCROLL_EVENT_THROTTLE_MS = 16
const FILTER_SUMMARY_SEPARATOR = ' · '

type SSSearchResultsListProps<T> = {
  data: T[]
  emptyLabel: string
  filterSummary: string[]
  filters: ReactNode
  ItemSeparatorComponent?: FlashListProps<T>['ItemSeparatorComponent']
  keyExtractor: (item: T) => string
  onClearAll: () => void
  renderItem: ListRenderItem<T>
  resultsLabel: string
}

function SSSearchResultsList<T>({
  data,
  emptyLabel,
  filterSummary,
  filters,
  ItemSeparatorComponent,
  keyExtractor,
  onClearAll,
  renderItem,
  resultsLabel
}: SSSearchResultsListProps<T>) {
  const listRef = useRef<FlashListRef<T>>(null)
  const [filtersHeight, setFiltersHeight] = useState(0)
  const [isPastFilters, setIsPastFilters] = useState(false)

  const hasFilters = filterSummary.length > 0
  const showPinnedFilters = hasFilters && isPastFilters

  function handleFiltersLayout(event: LayoutChangeEvent) {
    setFiltersHeight(event.nativeEvent.layout.height)
  }

  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setIsPastFilters(event.nativeEvent.contentOffset.y > filtersHeight)
  }

  function handleClearAll() {
    onClearAll()
    setIsPastFilters(false)
    listRef.current?.scrollToOffset({ animated: false, offset: 0 })
  }

  const header = (
    <View onLayout={handleFiltersLayout}>
      <SSVStack gap="md" style={styles.filters}>
        {filters}
        <SSHStack justifyBetween style={styles.summary}>
          <SSText color="muted" size="sm">
            {resultsLabel}
          </SSText>
          {hasFilters ? (
            <SSText size="sm" onPress={handleClearAll}>
              {t('account.search.clearAll')}
            </SSText>
          ) : null}
        </SSHStack>
      </SSVStack>
    </View>
  )

  return (
    <View style={styles.listWrap}>
      <FlashList
        ref={listRef}
        onScroll={handleScroll}
        scrollEventThrottle={SCROLL_EVENT_THROTTLE_MS}
        data={data}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        ItemSeparatorComponent={ItemSeparatorComponent}
        ListHeaderComponent={header}
        maintainVisibleContentPosition={DISABLED_CONTENT_POSITION}
        ListEmptyComponent={
          <SSText color="muted" center style={styles.empty}>
            {emptyLabel}
          </SSText>
        }
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      />
      {showPinnedFilters ? (
        <SSHStack gap="sm" justifyBetween style={styles.pinnedFilters}>
          <SSText size="sm" numberOfLines={1} style={styles.pinnedSummary}>
            {filterSummary.join(FILTER_SUMMARY_SEPARATOR)}
          </SSText>
          <SSText size="sm" onPress={handleClearAll}>
            {t('account.search.clear')}
          </SSText>
        </SSHStack>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  empty: { paddingTop: 40 },
  filters: { paddingBottom: 12 },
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
  summary: {
    borderBottomColor: Colors.gray[900],
    borderBottomWidth: 1,
    paddingBottom: 8
  }
})

export default SSSearchResultsList
