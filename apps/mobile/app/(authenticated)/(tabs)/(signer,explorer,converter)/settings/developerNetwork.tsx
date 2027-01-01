import type { ListRenderItemInfo } from '@shopify/flash-list'
import { Stack } from 'expo-router'
import { useDeferredValue, useState } from 'react'
import { StyleSheet } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { clearNetworkLog } from '@/api/networkLog/recorder'
import SSNetworkLogDetailsModal from '@/components/networkLog/SSNetworkLogDetailsModal'
import SSNetworkLogFieldsModal from '@/components/networkLog/SSNetworkLogFieldsModal'
import SSNetworkLogFilterModal from '@/components/networkLog/SSNetworkLogFilterModal'
import SSNetworkLogRow from '@/components/networkLog/SSNetworkLogRow'
import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSDeveloperRoute from '@/components/SSDeveloperRoute'
import SSModal from '@/components/SSModal'
import SSSearchResultsList from '@/components/SSSearchResultsList'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { NETWORK_LOG_NO_FILTERS } from '@/constants/networkLog'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { tn as _tn } from '@/locales'
import { useNetworkLogStore } from '@/store/networkLog'
import { useNetworkLogSettingsStore } from '@/store/networkLogSettings'
import type {
  NetworkLogEntry,
  NetworkLogField,
  NetworkLogFilterKey,
  NetworkLogFilters
} from '@/types/models/NetworkLog'
import { saveFile } from '@/utils/filesystem'
import {
  describeNetworkLogFilters,
  filterNetworkLog,
  findLatestEntry,
  getNetworkLogFilename,
  getNetworkLogFilterOptions,
  networkLogToCsv,
  toggleNetworkLogField,
  toggleNetworkLogFilter
} from '@/utils/networkLog/view'

const tn = _tn('settings.developer.network')

type NetworkLogSheet = 'clear' | 'export' | 'fields' | 'filters' | 'none'

function getEntryKey(entry: NetworkLogEntry) {
  return String(entry.id)
}

function DeveloperNetworkScreen() {
  const liveEntries = useNetworkLogStore((state) => state.entries)
  const [enabled, setEnabled, setVisibleFields, visibleFields] =
    useNetworkLogSettingsStore(
      useShallow((state) => [
        state.enabled,
        state.setEnabled,
        state.setVisibleFields,
        state.visibleFields
      ])
    )

  // A wallet sync logs many requests per second; typing and scrolling go first.
  const entries = useDeferredValue(liveEntries)

  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(NETWORK_LOG_NO_FILTERS)
  const [sheet, setSheet] = useState<NetworkLogSheet>('none')
  const [selectedEntry, setSelectedEntry] = useState<NetworkLogEntry | null>(
    null
  )
  const [exporting, setExporting] = useState(false)

  const results = filterNetworkLog(entries, query, filters)

  function closeSheet() {
    setSheet('none')
  }

  function handleClearFilters() {
    setQuery('')
    setFilters(NETWORK_LOG_NO_FILTERS)
  }

  function handleToggleFilter<Key extends NetworkLogFilterKey>(
    key: Key,
    value: NetworkLogFilters[Key][number]
  ) {
    setFilters((current) => toggleNetworkLogFilter(current, key, value))
  }

  function handleToggleField(field: NetworkLogField) {
    setVisibleFields(toggleNetworkLogField(visibleFields, field))
  }

  function handleClearLog() {
    const isCleared = clearNetworkLog()
    closeSheet()
    if (!isCleared) {
      toast.error(tn('clearFailed'))
      return
    }
    toast.success(tn('cleared'))
  }

  async function handleExport() {
    setExporting(true)
    try {
      const didSave = await saveFile({
        fileContent: networkLogToCsv(results),
        filename: getNetworkLogFilename(new Date()),
        mimeType: 'text/csv'
      })
      if (didSave) {
        closeSheet()
        toast.success(tn('exported'))
      }
    } catch {
      toast.error(tn('exportFailed'))
    }
    setExporting(false)
  }

  function renderEntry({ item }: ListRenderItemInfo<NetworkLogEntry>) {
    return (
      <SSNetworkLogRow
        entry={item}
        onPress={setSelectedEntry}
        visibleFields={visibleFields}
      />
    )
  }

  const controls = (
    <SSVStack>
      <SSVStack gap="xs">
        <SSCheckbox
          label={tn('record')}
          onPress={() => setEnabled(!enabled)}
          selected={enabled}
        />
        <SSText color="muted" size="sm">
          {tn('description')}
        </SSText>
      </SSVStack>
      <SSTextInput
        align="left"
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={setQuery}
        placeholder={tn('searchPlaceholder')}
        value={query}
      />
      <SSHStack gap="sm">
        <SSButton
          label={tn('filters')}
          onPress={() => setSheet('filters')}
          style={styles.action}
          variant="outline"
        />
        <SSButton
          label={tn('fields')}
          onPress={() => setSheet('fields')}
          style={styles.action}
          variant="outline"
        />
      </SSHStack>
      <SSHStack gap="sm">
        <SSButton
          disabled={results.length === 0}
          label={tn('export')}
          onPress={() => setSheet('export')}
          style={styles.action}
          variant="outline"
        />
        <SSButton
          disabled={entries.length === 0}
          label={tn('clear')}
          onPress={() => setSheet('clear')}
          style={styles.action}
          variant="outline"
        />
      </SSHStack>
    </SSVStack>
  )

  return (
    <SSMainLayout style={styles.layout}>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => <SSText uppercase>{tn('title')}</SSText>
        }}
      />
      <SSSearchResultsList
        data={results}
        emptyLabel={tn(entries.length === 0 ? 'empty' : 'noMatches')}
        filters={controls}
        filterSummary={describeNetworkLogFilters(query, filters)}
        keyExtractor={getEntryKey}
        onClearAll={handleClearFilters}
        renderItem={renderEntry}
        resultsLabel={tn('results', { count: results.length })}
      />
      <SSNetworkLogDetailsModal
        entry={findLatestEntry(entries, selectedEntry)}
        onClose={() => setSelectedEntry(null)}
      />
      <SSNetworkLogFilterModal
        filters={filters}
        onClose={closeSheet}
        onReset={() => setFilters(NETWORK_LOG_NO_FILTERS)}
        onToggle={handleToggleFilter}
        options={getNetworkLogFilterOptions(entries)}
        visible={sheet === 'filters'}
      />
      <SSNetworkLogFieldsModal
        onClose={closeSheet}
        onToggle={handleToggleField}
        visible={sheet === 'fields'}
        visibleFields={visibleFields}
      />
      <SSModal
        confirmLabel={tn('clear')}
        confirmVariant="danger"
        fullOpacity
        onClose={closeSheet}
        onConfirm={handleClearLog}
        title={tn('clear')}
        visible={sheet === 'clear'}
      >
        <SSText center color="muted">
          {tn('clearWarning')}
        </SSText>
      </SSModal>
      <SSModal
        confirmLabel={tn('export')}
        confirmLoading={exporting}
        confirmVariant="secondary"
        fullOpacity
        onClose={closeSheet}
        onConfirm={handleExport}
        title={tn('export')}
        visible={sheet === 'export'}
      >
        <SSText center color="muted">
          {tn('exportWarning', { count: results.length })}
        </SSText>
      </SSModal>
    </SSMainLayout>
  )
}

export default function DeveloperNetwork() {
  return (
    <SSDeveloperRoute>
      <DeveloperNetworkScreen />
    </SSDeveloperRoute>
  )
}

const styles = StyleSheet.create({
  action: { flex: 1, width: undefined },
  layout: { paddingBottom: 0 }
})
