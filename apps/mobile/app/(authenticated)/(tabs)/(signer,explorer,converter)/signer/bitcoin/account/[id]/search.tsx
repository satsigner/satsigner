import { Slider } from '@miblanchard/react-native-slider'
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import SSButton from '@/components/SSButton'
import SSDatePicker from '@/components/SSDatePicker'
import SSRadioButton from '@/components/SSRadioButton'
import SSSearchResultsList from '@/components/SSSearchResultsList'
import SSSearchTagFilter from '@/components/SSSearchTagFilter'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import SSTransactionCard from '@/components/SSTransactionCard'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { Colors, Sizes } from '@/styles'
import type { Transaction } from '@/types/models/Transaction'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { getAutomaticTagsByTxid } from '@/utils/automaticTags'
import { formatDate } from '@/utils/format'
import { toggleTag } from '@/utils/searchFilters'
import {
  dateToDayIndex,
  describeActiveFilters,
  dayIndexToDate,
  filterTransactions,
  getTransactionDateBounds,
  getTransactionTags
} from '@/utils/transactionSearch'
import type { TransactionDirection } from '@/utils/transactionSearch'

type DateEdge = 'from' | 'to'
type DateInputMode = 'calendar' | 'slider'

const BITCOIN_GENESIS_YEAR = 2009
const DATE_PICKER_HEIGHT = 160
const DATE_PICKER_MARK_HEIGHT = 40
const SLIDER_STEP_DAYS = 1
const DIRECTION_OPTIONS = [
  { direction: undefined, labelKey: 'account.search.directionAll' },
  { direction: 'send', labelKey: 'account.search.directionSent' },
  { direction: 'receive', labelKey: 'account.search.directionReceived' }
] as const satisfies {
  direction: TransactionDirection | undefined
  labelKey: string
}[]

function getTransactionKey(transaction: Transaction) {
  return transaction.id
}

export default function AccountTransactionSearchPage() {
  const router = useRouter()
  const { id } = useLocalSearchParams<AccountSearchParams>()
  const account = useAccountsStore((state) =>
    state.accounts.find((a) => a.id === id)
  )
  const blockHeight = useBlockchainStore((state) => state.lastKnownBlockHeight)
  const display = useDisplayPreferences()

  const [query, setQuery] = useState('')
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [direction, setDirection] = useState<TransactionDirection>()
  const [dateRange, setDateRange] = useState<
    Record<DateEdge, Date | undefined>
  >({ from: undefined, to: undefined })
  const [editingEdge, setEditingEdge] = useState<DateEdge>()
  const [dateInputMode, setDateInputMode] = useState<DateInputMode>('slider')

  if (!account || !id) {
    return <Redirect href="/" />
  }

  const automaticTagsByTxid = getAutomaticTagsByTxid(account)
  const availableTags = getTransactionTags(
    account.transactions,
    automaticTagsByTxid
  )
  const dateBounds = getTransactionDateBounds(account.transactions)
  const isSliderMode = dateInputMode === 'slider' && dateBounds !== undefined
  const activeFilters = {
    direction,
    from: dateRange.from,
    query,
    tags: selectedTags,
    to: dateRange.to
  }
  const results = filterTransactions(
    account.transactions,
    activeFilters,
    automaticTagsByTxid
  )
  const filterSummary = describeActiveFilters(activeFilters)

  function handleToggleTag(tag: string) {
    setSelectedTags((tags) => toggleTag(tags, tag))
  }

  function handleToggleEdge(edge: DateEdge) {
    setEditingEdge((current) => (current === edge ? undefined : edge))
    setDateRange((range) => ({ ...range, [edge]: range[edge] ?? new Date() }))
  }

  function handleDateChange(date: Date) {
    if (!editingEdge) {
      return
    }
    setDateRange((range) => ({ ...range, [editingEdge]: date }))
  }

  function handleClearEdge() {
    if (!editingEdge) {
      return
    }
    setDateRange((range) => ({ ...range, [editingEdge]: undefined }))
    setEditingEdge(undefined)
  }

  function handleToggleDateInputMode() {
    setEditingEdge(undefined)
    setDateInputMode((mode) => (mode === 'slider' ? 'calendar' : 'slider'))
  }

  function handleSliderChange([fromIndex, toIndex]: number[]) {
    if (!dateBounds) {
      return
    }
    const { dayCount, first } = dateBounds
    setDateRange({
      from: fromIndex > 0 ? dayIndexToDate(first, fromIndex) : undefined,
      to: toIndex < dayCount ? dayIndexToDate(first, toIndex) : undefined
    })
  }

  function sliderValue(bounds: NonNullable<typeof dateBounds>) {
    const fromIndex = dateRange.from
      ? Math.max(0, dateToDayIndex(bounds.first, dateRange.from))
      : 0
    const toIndex = dateRange.to
      ? Math.min(bounds.dayCount, dateToDayIndex(bounds.first, dateRange.to))
      : bounds.dayCount
    return [fromIndex, toIndex]
  }

  function handleClearAll() {
    setQuery('')
    setDirection(undefined)
    setSelectedTags([])
    setDateRange({ from: undefined, to: undefined })
    setEditingEdge(undefined)
  }

  function handleOpenTransaction(txid: string) {
    router.navigate(`/signer/bitcoin/account/${id}/transaction/${txid}`)
  }

  function handleOpenFiatSettings() {
    router.navigate('/settings/features/fiatData')
  }

  function edgeLabel(edge: DateEdge) {
    const date = dateRange[edge]
    const value = date ? formatDate(date) : t('account.search.anyDate')
    return `${t(`account.search.${edge}`)}: ${value}`
  }

  function renderTransaction({ item }: { item: Transaction }) {
    return (
      <SSTransactionCard
        {...display}
        transaction={item}
        automaticTags={automaticTagsByTxid.get(item.id)}
        expand={false}
        blockHeight={blockHeight}
        onPress={() => handleOpenTransaction(item.id)}
        onOpenFiatSettings={handleOpenFiatSettings}
      />
    )
  }

  const filters = (
    <>
      <SSTextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t('account.search.placeholder')}
        autoCapitalize="none"
        autoCorrect={false}
      />

      <SSHStack gap="xs">
        {DIRECTION_OPTIONS.map((option) => (
          <SSRadioButton
            key={option.labelKey}
            variant="outline"
            label={t(option.labelKey)}
            selected={direction === option.direction}
            onPress={() => setDirection(option.direction)}
            style={styles.edgeButton}
          />
        ))}
      </SSHStack>

      <SSSearchTagFilter
        tags={availableTags}
        selectedTags={selectedTags}
        onToggle={handleToggleTag}
      />

      <SSVStack gap="xs">
        <SSHStack justifyBetween>
          <SSText color="muted" size="xs" uppercase>
            {t('account.search.dateRange')}
          </SSText>
          {dateBounds ? (
            <SSText size="xs" uppercase onPress={handleToggleDateInputMode}>
              {isSliderMode
                ? t('account.search.useCalendar')
                : t('account.search.useSlider')}
            </SSText>
          ) : null}
        </SSHStack>
        {isSliderMode ? (
          <SSVStack gap="none">
            <Slider
              minimumValue={0}
              maximumValue={dateBounds.dayCount}
              step={SLIDER_STEP_DAYS}
              value={sliderValue(dateBounds)}
              onValueChange={handleSliderChange}
              containerStyle={styles.slider}
              minimumTrackTintColor={Colors.gray[400]}
              maximumTrackTintColor={Colors.gray[800]}
              trackStyle={styles.sliderTrack}
              thumbTintColor={Colors.white}
              thumbStyle={styles.sliderThumb}
            />
            <SSHStack justifyBetween>
              <SSText size="sm">
                {formatDate(dateRange.from ?? dateBounds.first)}
              </SSText>
              <SSText size="sm">
                {formatDate(
                  dateRange.to ??
                    dayIndexToDate(dateBounds.first, dateBounds.dayCount)
                )}
              </SSText>
            </SSHStack>
          </SSVStack>
        ) : (
          <>
            <SSHStack gap="xs">
              <SSRadioButton
                variant="outline"
                label={edgeLabel('from')}
                selected={editingEdge === 'from'}
                onPress={() => handleToggleEdge('from')}
                style={styles.edgeButton}
              />
              <SSRadioButton
                variant="outline"
                label={edgeLabel('to')}
                selected={editingEdge === 'to'}
                onPress={() => handleToggleEdge('to')}
                style={styles.edgeButton}
              />
            </SSHStack>
            {editingEdge ? (
              <SSVStack gap="xs">
                <View style={styles.pickerWrap}>
                  <SSDatePicker
                    key={editingEdge}
                    value={dateRange[editingEdge]}
                    onChange={handleDateChange}
                    width="90%"
                    height={DATE_PICKER_HEIGHT}
                    fontSize={Sizes.text.fontSize.xl}
                    textColor={Colors.white}
                    fadeColor={Colors.gray[950]}
                    markColor={Colors.gray[950]}
                    markHeight={DATE_PICKER_MARK_HEIGHT}
                    startYear={BITCOIN_GENESIS_YEAR}
                  />
                </View>
                <SSButton
                  label={t('account.search.clearDate')}
                  variant="ghost"
                  onPress={handleClearEdge}
                />
              </SSVStack>
            ) : null}
          </>
        )}
      </SSVStack>
    </>
  )

  return (
    <SSMainLayout style={styles.layout}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('account.search.title')}</SSText>
          )
        }}
      />
      <SSSearchResultsList
        data={results}
        renderItem={renderTransaction}
        keyExtractor={getTransactionKey}
        filters={filters}
        filterSummary={filterSummary}
        resultsLabel={t('account.search.results', { count: results.length })}
        emptyLabel={t('account.search.empty')}
        onClearAll={handleClearAll}
      />
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  edgeButton: { flex: 1 },
  layout: { paddingBottom: 0 },
  pickerWrap: { alignItems: 'center' },
  slider: { width: '100%' },
  sliderThumb: { borderRadius: 11, height: 22, width: 22 },
  sliderTrack: { borderRadius: 6, height: 6 }
})
