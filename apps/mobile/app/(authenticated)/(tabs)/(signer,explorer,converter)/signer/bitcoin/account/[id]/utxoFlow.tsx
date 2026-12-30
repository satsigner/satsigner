import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet } from 'react-native'

import SSCheckbox from '@/components/SSCheckbox'
import SSModal from '@/components/SSModal'
import type { SSTextProps } from '@/components/SSText'
import SSText from '@/components/SSText'
import SSUtxoFlowChart from '@/components/SSUtxoFlowChart'
import SSUtxoFlowLegend from '@/components/SSUtxoFlowLegend'
import SSUtxoFlowNodeDetails from '@/components/SSUtxoFlowNodeDetails'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { Layout } from '@/styles'
import type { UtxoFlowFilters } from '@/types/models/UtxoFlow'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import {
  buildUtxoFlowGraph,
  buildUtxoFlowView,
  getUtxoFlowDefaultFilters,
  getUtxoFlowLineageIds,
  isUtxoFlowFilterHeavy,
  layoutUtxoFlow,
  setUtxoFlowFilterOverride
} from '@/utils/utxoFlow'

const FILTER_LABEL_PROPS: SSTextProps = { color: 'white', size: 'sm' }

const FILTER_OPTIONS: { key: keyof UtxoFlowFilters; labelKey: string }[] = [
  { key: 'showSpent', labelKey: 'utxoFlow.filter.showSpent' },
  { key: 'showExternal', labelKey: 'utxoFlow.filter.showExternal' },
  { key: 'showSenderChange', labelKey: 'utxoFlow.filter.showSenderChange' },
  { key: 'onlyLineage', labelKey: 'utxoFlow.filter.onlyLineage' },
  { key: 'showLabels', labelKey: 'utxoFlow.filter.showLabels' }
]

export default function UtxoFlowPage() {
  const { id } = useLocalSearchParams<AccountSearchParams>()
  const router = useRouter()
  const account = useAccountsStore((state) =>
    state.accounts.find((a) => a.id === id)
  )
  const { currencyUnit, privacyMode, useZeroPadding } = useDisplayPreferences()
  const [filterOverrides, setFilterOverrides] = useState<
    Partial<UtxoFlowFilters>
  >({})
  const [selectedId, setSelectedId] = useState<string>()
  const [heavyFilterToConfirm, setHeavyFilterToConfirm] =
    useState<keyof UtxoFlowFilters>()

  if (!account) {
    return <Redirect href="/" />
  }

  const graph = buildUtxoFlowGraph(account)
  const nodeCount = graph.nodes.length
  const filters = {
    ...getUtxoFlowDefaultFilters(nodeCount),
    ...filterOverrides
  }
  const hasHeavyFilterOff = FILTER_OPTIONS.some(
    ({ key }) => !filters[key] && isUtxoFlowFilterHeavy(key, nodeCount)
  )
  const heavyFilterOption = FILTER_OPTIONS.find(
    ({ key }) => key === heavyFilterToConfirm
  )
  const selectedNode = selectedId ? graph.nodeById.get(selectedId) : undefined
  const lineageIds = selectedNode
    ? getUtxoFlowLineageIds(graph, selectedNode.id)
    : undefined
  const layout = layoutUtxoFlow(buildUtxoFlowView(graph, filters, lineageIds))

  function setFilter(key: keyof UtxoFlowFilters, isOn: boolean) {
    setFilterOverrides((current) =>
      setUtxoFlowFilterOverride(current, key, isOn, nodeCount)
    )
  }

  function toggleFilter(key: keyof UtxoFlowFilters) {
    const isTurningOn = !filters[key]
    if (isTurningOn && isUtxoFlowFilterHeavy(key, nodeCount)) {
      setHeavyFilterToConfirm(key)
      return
    }
    setFilter(key, isTurningOn)
  }

  function closeHeavyFilterWarning() {
    setHeavyFilterToConfirm(undefined)
  }

  function confirmHeavyFilter() {
    if (heavyFilterToConfirm) {
      setFilter(heavyFilterToConfirm, true)
    }
    closeHeavyFilterWarning()
  }

  function clearSelection() {
    setSelectedId(undefined)
  }

  function openSelectedNodeDetails() {
    if (!selectedNode) {
      return
    }
    const { txid } = selectedNode
    if (selectedNode.kind === 'tx') {
      router.navigate(`/signer/bitcoin/account/${id}/transaction/${txid}`)
      return
    }
    router.navigate(
      `/signer/bitcoin/account/${id}/transaction/${txid}/utxo/${selectedNode.vout}`
    )
  }

  return (
    <SSMainLayout style={styles.main}>
      <Stack.Screen
        options={{
          headerTitle: () => <SSText uppercase>{t('utxoFlow.title')}</SSText>
        }}
      />
      <SSVStack gap="sm" style={styles.header}>
        <SSText size="xs" color="muted">
          {t('utxoFlow.summary', {
            linked: graph.summary.linkedUnspentCount,
            merges: graph.summary.mergeCount,
            unspent: graph.summary.unspentCount
          })}
        </SSText>
        <SSHStack gap="sm" style={styles.filters}>
          {FILTER_OPTIONS.map(({ key, labelKey }) => (
            <SSCheckbox
              key={key}
              label={t(labelKey)}
              labelProps={FILTER_LABEL_PROPS}
              selected={filters[key]}
              onPress={() => toggleFilter(key)}
            />
          ))}
        </SSHStack>
        {hasHeavyFilterOff && (
          <SSText size="xs" color="muted">
            {t('utxoFlow.heavy.notice')}
          </SSText>
        )}
        <SSUtxoFlowLegend />
      </SSVStack>
      {nodeCount === 0 ? (
        <SSText color="muted" center style={styles.empty}>
          {t('utxoFlow.empty')}
        </SSText>
      ) : (
        <SSUtxoFlowChart
          layout={layout}
          selectedId={selectedNode?.id}
          highlightedIds={lineageIds}
          showLabels={filters.showLabels}
          currencyUnit={currencyUnit}
          privacyMode={privacyMode}
          useZeroPadding={useZeroPadding}
          onSelectNode={setSelectedId}
        />
      )}
      {selectedNode && (
        <SSUtxoFlowNodeDetails
          node={selectedNode}
          currencyUnit={currencyUnit}
          privacyMode={privacyMode}
          useZeroPadding={useZeroPadding}
          onOpenDetails={openSelectedNodeDetails}
          onClear={clearSelection}
        />
      )}
      <SSModal
        visible={heavyFilterOption !== undefined}
        title={t('utxoFlow.heavy.title')}
        confirmLabel={t('utxoFlow.heavy.confirm')}
        confirmVariant="secondary"
        onConfirm={confirmHeavyFilter}
        onClose={closeHeavyFilterWarning}
      >
        {heavyFilterOption && (
          <SSText color="muted" center>
            {t('utxoFlow.heavy.description', {
              feature: t(heavyFilterOption.labelKey)
            })}
          </SSText>
        )}
      </SSModal>
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  empty: {
    flex: 1
  },
  filters: {
    flexWrap: 'wrap'
  },
  header: {
    paddingBottom: Layout.vStack.gap.sm
  },
  main: {
    paddingBottom: Layout.vStack.gap.md
  }
})
