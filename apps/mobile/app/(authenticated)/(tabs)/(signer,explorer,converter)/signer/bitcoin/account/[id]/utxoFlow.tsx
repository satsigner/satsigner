import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet } from 'react-native'

import SSCheckbox from '@/components/SSCheckbox'
import type { SSTextProps } from '@/components/SSText'
import SSText from '@/components/SSText'
import SSUtxoFlowChart from '@/components/SSUtxoFlowChart'
import SSUtxoFlowLegend from '@/components/SSUtxoFlowLegend'
import SSUtxoFlowNodeDetails from '@/components/SSUtxoFlowNodeDetails'
import { UTXO_FLOW_DEFAULT_FILTERS } from '@/constants/utxoFlow'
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
  getUtxoFlowLineageIds,
  layoutUtxoFlow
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
  const [filters, setFilters] = useState(UTXO_FLOW_DEFAULT_FILTERS)
  const [selectedId, setSelectedId] = useState<string>()

  if (!account) {
    return <Redirect href="/" />
  }

  const graph = buildUtxoFlowGraph(account)
  const selectedNode = selectedId ? graph.nodeById.get(selectedId) : undefined
  const lineageIds = selectedNode
    ? getUtxoFlowLineageIds(graph, selectedNode.id)
    : undefined
  const layout = layoutUtxoFlow(buildUtxoFlowView(graph, filters, lineageIds))

  function toggleFilter(key: keyof UtxoFlowFilters) {
    setFilters((current) => ({ ...current, [key]: !current[key] }))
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
        <SSUtxoFlowLegend />
      </SSVStack>
      {graph.nodes.length === 0 ? (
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
