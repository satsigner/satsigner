import { Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useShallow } from 'zustand/react/shallow'

import { resolveExplorerTxStatus } from '@/api/explorerTransaction'
import SSAddressDisplay from '@/components/SSAddressDisplay'
import SSBackendSourceLabel from '@/components/SSBackendSourceLabel'
import SSButton from '@/components/SSButton'
import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSDetailsList from '@/components/SSDetailsList'
import SSExplorerCapabilityBanner from '@/components/SSExplorerCapabilityBanner'
import SSLoader from '@/components/SSLoader'
import SSMultipleSankeyDiagram from '@/components/SSMultipleSankeyDiagram'
import SSSeparator from '@/components/SSSeparator'
import SSStyledSatText from '@/components/SSStyledSatText'
import SSText from '@/components/SSText'
import SSTimeAgoText from '@/components/SSTimeAgoText'
import SSTransactionChart from '@/components/SSTransactionChart'
import SSTransactionDecoded from '@/components/SSTransactionDecoded'
import { getExplorerExampleTransaction } from '@/constants/explorerExamples'
import { MS_PER_SECOND } from '@/constants/time'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useExplorerServer } from '@/hooks/useExplorerNetwork'
import { useExplorerTipHeight } from '@/hooks/useExplorerTipHeight'
import { useExplorerTransaction } from '@/hooks/useExplorerTransaction'
import { useExplorerTransactionEnrich } from '@/hooks/useExplorerTransactionEnrich'
import { useFiatData } from '@/hooks/useFiatData'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t, tn as _tn } from '@/locales'
import { usePriceStore } from '@/store/price'
import { Colors } from '@/styles'
import type {
  ExplorerTransaction,
  ExplorerTxStatus
} from '@/types/models/ExplorerTransaction'
import type { Output } from '@/types/models/Output'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import { getConfirmationsColorStyle } from '@/utils/confirmations'
import { getExplorerCapability } from '@/utils/explorerCapabilities'
import {
  formatConfirmations,
  formatDate,
  formatFiatPrice,
  formatNumber,
  formatSatsAsBtc,
  getCurrencyUnitLabel
} from '@/utils/format'
import { classifySpecialOutput, specialOutputTag } from '@/utils/specialOutput'

const tn = _tn('explorer.transaction')

function formatBtcAmount(sats: number): string {
  return `${formatSatsAsBtc(sats)} BTC`
}

function formatSatsFiatLabel(
  sats: number,
  btcPrice: number,
  fiatCurrency: string,
  showFiat: boolean
): string | null {
  if (!showFiat || btcPrice <= 0) {
    return null
  }
  return `${formatFiatPrice(sats, btcPrice)} ${fiatCurrency}`
}

type SatsAmountProps = {
  sats: number
  fiatLabel: string | null
}

function SatsAmount({ sats, fiatLabel }: SatsAmountProps) {
  return (
    <SSVStack gap="none">
      <SSText color="muted">{t('transaction.value')}</SSText>
      <SSHStack gap="xs" style={styles.amountRow}>
        <SSText size="lg">{formatNumber(sats)}</SSText>
        <SSText color="muted" size="sm">
          {t('bitcoin.sats')}
        </SSText>
      </SSHStack>
      <SSText color="muted">{formatBtcAmount(sats)}</SSText>
      {fiatLabel ? (
        <SSText color="muted" size="sm">
          {fiatLabel}
        </SSText>
      ) : null}
    </SSVStack>
  )
}

function buildInputsMap(tx: ExplorerTransaction): Map<string, Utxo> {
  const nonCoinbaseInputs = tx.inputs.filter((inp) => !inp.isCoinbase)
  if (nonCoinbaseInputs.length === 0) {
    return new Map<string, Utxo>()
  }

  const totalOutputValue = tx.outputs.reduce((sum, o) => sum + o.value, 0)
  const knownTotal = nonCoinbaseInputs.reduce(
    (sum, inp) => sum + (inp.value ?? 0),
    0
  )
  const missingCount = nonCoinbaseInputs.filter(
    (inp) => typeof inp.value !== 'number'
  ).length
  const approxInputValue =
    missingCount > 0
      ? Math.max(0, Math.round((totalOutputValue - knownTotal) / missingCount))
      : 0
  const map = new Map<string, Utxo>()

  for (const inp of nonCoinbaseInputs) {
    map.set(`${inp.prevTxid}:${inp.prevVout}`, {
      addressTo: inp.address ?? '',
      keychain: 'external',
      txid: inp.prevTxid,
      value: inp.value ?? approxInputValue,
      vout: inp.prevVout
    })
  }
  return map
}

function buildOutputsList(tx: ExplorerTransaction): Output[] {
  return tx.outputs.map((out, i) => ({
    amount: out.value,
    label: tn('output', { index: i.toString() }),
    localId: `output-${i}`,
    to: out.address ?? ''
  }))
}

function explorerHistoryFee(tx: ExplorerTransaction): {
  feeRate: number
  minerFeeSats: number | undefined
} {
  const nonCoinbaseInputs = tx.inputs.filter((inp) => !inp.isCoinbase)
  // Only Esplora/mempool JSON exposes prevout values. On electrum / rpc / hex
  // fallback they are unknown, so the fee is unknowable — return undefined so
  // the chart falls back to feeRate × vsize instead of asserting a fee of zero.
  const hasKnownInputValues = nonCoinbaseInputs.some(
    (inp) => typeof inp.value === 'number'
  )
  if (!hasKnownInputValues) {
    return { feeRate: 0, minerFeeSats: undefined }
  }
  const totalIn = nonCoinbaseInputs.reduce(
    (sum, inp) => sum + (inp.value ?? 0),
    0
  )
  const totalOut = tx.outputs.reduce((sum, o) => sum + o.value, 0)
  const minerFeeSats = Math.max(0, totalIn - totalOut)
  const feeRate = tx.vsize > 0 ? minerFeeSats / tx.vsize : 0
  return { feeRate, minerFeeSats }
}

function buildStatusItems(
  status: ExplorerTxStatus,
  spentOutputsCount: number | undefined
): [string, string][] {
  const confirmationText = status.confirmed
    ? status.confirmations !== undefined
      ? formatNumber(status.confirmations)
      : '--'
    : '0'
  const items: [string, string][] = [
    [
      tn('status'),
      status.confirmed
        ? t('bitcoin.confirmations.confirmed')
        : t('bitcoin.confirmations.unconfirmed')
    ],
    [tn('confirmations'), confirmationText],
    [
      tn('blockHeight'),
      status.blockHeight !== undefined ? formatNumber(status.blockHeight) : '--'
    ],
    [
      tn('blockTime'),
      status.blockTime ? formatDate(status.blockTime * MS_PER_SECOND) : '--'
    ]
  ]
  if (spentOutputsCount !== undefined) {
    items.push([tn('spentOutputs'), spentOutputsCount.toString()])
  }
  return items
}

function buildChartTransaction(tx: ExplorerTransaction): Transaction {
  const totalOutputValue = tx.outputs.reduce((sum, o) => sum + o.value, 0)

  return {
    id: tx.txid,
    lockTimeEnabled: false,
    prices: {},
    received: totalOutputValue,
    sent: 0,
    size: tx.size,
    type: 'receive',
    version: tx.version,
    vin: tx.inputs.map((inp) => ({
      previousOutput: { txid: inp.prevTxid, vout: inp.prevVout },
      scriptSig: inp.scriptSig,
      sequence: inp.sequence,
      // Leave unknown prevouts undefined so the chart can equal-split for
      // display without treating the fee as known (avoids negative fees from
      // rounding on large multi-input txs like pizza day).
      value: inp.isCoinbase ? totalOutputValue : inp.value,
      witness: []
    })),
    vout: tx.outputs.map((out) => ({
      address: out.address ?? '',
      script: out.script,
      value: out.value
    })),
    vsize: tx.vsize,
    weight: tx.weight
  }
}

export default function ExplorerTransactionDetail() {
  const { txid } = useLocalSearchParams<{ txid: string }>()
  const insets = useSafeAreaInsets()
  const [showFlow, setShowFlow] = useState(false)

  const { network, server } = useExplorerServer()
  const sourceLabel = `${server.name} (${server.backend})`
  const txCapability = getExplorerCapability(server.backend, 'txLookup')
  const { currencyUnit, useZeroPadding } = useDisplayPreferences()
  const [fiatCurrency, btcPrice] = usePriceStore(
    useShallow((state) => [state.fiatCurrency, state.btcPrice])
  )
  const { showCurrentFiat } = useFiatData()

  const resolvedTxid = Array.isArray(txid) ? txid[0] : (txid ?? null)
  const example = getExplorerExampleTransaction(resolvedTxid)
  const {
    data: tx,
    isLoading,
    isError,
    isRefetching,
    loadingPhase,
    loadFromMempool,
    mempoolError,
    refetch,
    useMempool
  } = useExplorerTransaction(resolvedTxid)
  const {
    data: enrichment,
    isError: enrichError,
    isLoading: isEnriching,
    loadFromMempool: loadEnrichment,
    loaded: enrichLoaded
  } = useExplorerTransactionEnrich(resolvedTxid)

  const needsTipForConfirmations = Boolean(
    (tx?.status?.confirmed && tx.status.confirmations === undefined) ||
    (enrichment?.status.confirmed && tx?.status?.confirmations === undefined)
  )
  const { data: tipHeight } = useExplorerTipHeight(needsTipForConfirmations)

  const effectiveStatus = resolveExplorerTxStatus(
    tx?.status,
    enrichment?.status,
    tipHeight
  )
  const headerConfirmations = effectiveStatus
    ? effectiveStatus.confirmed
      ? (effectiveStatus.confirmations ?? null)
      : 0
    : undefined

  const displaySourceLabel = useMempool ? 'mempool.space' : sourceLabel
  const statusFromExternal = useMempool || (!tx?.status && Boolean(enrichment))

  const inputsMap = tx ? buildInputsMap(tx) : new Map<string, Utxo>()
  const outputsList = tx ? buildOutputsList(tx) : []
  const historyFee = tx
    ? explorerHistoryFee(tx)
    : { feeRate: 0, minerFeeSats: undefined }

  function hideFlow() {
    setShowFlow(false)
  }

  function revealFlow() {
    setShowFlow(true)
  }

  function loadTxFromMempool() {
    loadFromMempool()
    loadEnrichment()
  }

  function handleRefresh() {
    void refetch()
  }

  const stackScreen = (
    <Stack.Screen
      options={{
        headerTitle: () => (
          <SSVStack gap="none" style={styles.headerTitle}>
            {example ? (
              <SSText
                size="xs"
                color="muted"
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {example.label}
              </SSText>
            ) : null}
            <SSText uppercase numberOfLines={1} adjustsFontSizeToFit>
              {t('transaction.details.title')}
            </SSText>
          </SSVStack>
        )
      }}
    />
  )

  if (showFlow) {
    return (
      <View style={styles.flex}>
        {stackScreen}
        <SSMultipleSankeyDiagram
          btcPrice={btcPrice}
          fiatCurrency={fiatCurrency}
          fiatEnabled={showCurrentFiat}
          inputs={inputsMap}
          outputs={outputsList}
          feeRate={historyFee.feeRate}
          minerFeeSats={historyFee.minerFeeSats}
          knownSize={tx}
          walletSpendColors={false}
        />
        <View
          pointerEvents="box-none"
          style={[
            styles.closeButtonContainer,
            { paddingBottom: 16 + insets.bottom }
          ]}
        >
          <SSButton
            label={t('common.back')}
            variant="outline"
            onPress={hideFlow}
          />
        </View>
      </View>
    )
  }

  return (
    <ScrollView
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={handleRefresh}
          tintColor={Colors.white}
        />
      }
    >
      {stackScreen}
      <SSVStack style={styles.container}>
        {isLoading && (
          <View style={styles.loadingContainer}>
            <SSLoader size={80} />
            {loadingPhase !== null && (
              <SSText size="xxs" type="mono" center style={styles.loadingPhase}>
                {loadingPhase}
              </SSText>
            )}
          </View>
        )}

        {isError ? (
          <SSVStack gap="sm" style={styles.errorContainer} widthFull>
            <SSText color="muted" center>
              {mempoolError
                ? tn('mempoolLoadError')
                : server.backend === 'rpc'
                  ? tn('notFoundRpc')
                  : tn('notFound')}
            </SSText>
            {!mempoolError ? (
              <>
                <SSBackendSourceLabel label={sourceLabel} mono />
                <SSText size="xxs" type="mono" center style={styles.serverUrl}>
                  {server.url}
                </SSText>
              </>
            ) : null}
            {txCapability.whyKey && txCapability.fixKey ? (
              <SSExplorerCapabilityBanner
                why={t(txCapability.whyKey)}
                fix={t(txCapability.fixKey)}
                onLoad={loadTxFromMempool}
                loading={isLoading || isEnriching}
              />
            ) : (
              <SSExplorerCapabilityBanner
                why={tn('loadWhy')}
                fix={tn('loadFix')}
                onLoad={loadTxFromMempool}
                loading={isLoading || isEnriching}
              />
            )}
          </SSVStack>
        ) : null}

        {tx && (
          <>
            {/* Header — matches SSTxDetailsHeader layout */}
            <SSVStack gap="none" style={styles.header}>
              {effectiveStatus?.blockTime ? (
                <SSTimeAgoText
                  date={new Date(effectiveStatus.blockTime * MS_PER_SECOND)}
                />
              ) : null}
              <SSVStack gap="xs" style={styles.headerAmount}>
                <SSHStack gap="xs" style={styles.headerAmountRow}>
                  <SSStyledSatText
                    amount={tx.outputs.reduce((sum, o) => sum + o.value, 0)}
                    currency={currencyUnit}
                    decimals={0}
                    noColor
                    useZeroPadding={useZeroPadding}
                    weight="light"
                  />
                  <SSText color="muted">
                    {getCurrencyUnitLabel(currencyUnit)}
                  </SSText>
                </SSHStack>
              </SSVStack>
              <SSHStack gap="sm" style={styles.headerMetaRow}>
                {headerConfirmations !== undefined ? (
                  <SSText
                    weight="light"
                    style={getConfirmationsColorStyle(headerConfirmations)}
                  >
                    {formatConfirmations(headerConfirmations)}
                  </SSText>
                ) : null}
                <SSHStack gap="xs">
                  <SSText color="muted">
                    {t('common.from').toLowerCase()}
                  </SSText>
                  <SSText>
                    {tx.inputs.length}{' '}
                    {tx.inputs.length === 1
                      ? t('transaction.input.singular').toLowerCase()
                      : t('transaction.input.plural').toLowerCase()}
                  </SSText>
                  <SSText color="muted">{t('common.to').toLowerCase()}</SSText>
                  <SSText>
                    {tx.outputs.length}{' '}
                    {tx.outputs.length === 1
                      ? t('transaction.output.singular').toLowerCase()
                      : t('transaction.output.plural').toLowerCase()}
                  </SSText>
                </SSHStack>
              </SSHStack>
            </SSVStack>

            <SSTransactionChart
              network={network}
              transaction={buildChartTransaction(tx)}
              showUnspentLabel={false}
              walletSpendColors={false}
            />

            {inputsMap.size > 0 && (
              <SSButton
                label={t('transaction.loadHistory')}
                variant="outline"
                onPress={revealFlow}
              />
            )}

            {effectiveStatus ? (
              <SSVStack gap="xs">
                <SSDetailsList
                  columns={2}
                  headerSize="sm"
                  textSize="md"
                  uppercase={false}
                  items={buildStatusItems(
                    effectiveStatus,
                    enrichment
                      ? enrichment.outspends.filter((o) => o.spent).length
                      : undefined
                  )}
                />
                {statusFromExternal || enrichment ? (
                  <SSText size="xxs" style={styles.externalSource}>
                    mempool.space
                  </SSText>
                ) : null}
              </SSVStack>
            ) : null}

            {!enrichLoaded ? (
              <SSExplorerCapabilityBanner
                why={tx.status ? tn('enrichOutspendsWhy') : tn('enrichWhy')}
                fix={tx.status ? tn('enrichOutspendsFix') : tn('enrichFix')}
                onLoad={loadEnrichment}
                loading={isEnriching}
              />
            ) : null}

            {enrichLoaded && isEnriching ? (
              <View style={styles.loadingContainer}>
                <SSLoader size={80} />
              </View>
            ) : null}

            {enrichError ? (
              <SSText size="sm" color="muted" center>
                {tn('enrichError')}
              </SSText>
            ) : null}

            <SSSeparator color="gradient" />

            {/* Txid — matches SSLabelDetails layout */}
            <SSHStack justifyBetween style={styles.txidSection}>
              <SSVStack gap="sm" style={styles.txidContent}>
                <SSText uppercase color="muted">
                  {tn('txid')}
                </SSText>
                <SSClipboardCopy text={tx.txid} fullWidth>
                  <SSText type="mono" size="xs">
                    {tx.txid}
                  </SSText>
                </SSClipboardCopy>
                <SSBackendSourceLabel
                  label={displaySourceLabel}
                  isExternal={useMempool}
                />
              </SSVStack>
            </SSHStack>

            <SSSeparator color="gradient" />

            {/* Details grid */}
            <SSDetailsList
              columns={3}
              headerSize="sm"
              textSize="md"
              uppercase={false}
              items={[
                [tn('version'), tx.version.toString()],
                [tn('locktime'), tx.locktime.toString()],
                [tn('size'), `${tx.size} B`],
                [tn('vsize'), `${tx.vsize} vB`],
                [tn('weight'), `${tx.weight} WU`],
                [t('transaction.input.count'), tx.inputs.length.toString()],
                [t('transaction.output.count'), tx.outputs.length.toString()],
                [tn('segwit'), tx.isSegwit ? tn('yes') : tn('no')],
                [tn('coinbase'), tx.isCoinbase ? tn('yes') : tn('no')]
              ]}
            />

            <SSSeparator color="gradient" />
            <SSVStack gap="sm">
              <SSText uppercase color="muted">
                {t('transaction.decoded.title')}
              </SSText>
              {tx.hex ? (
                <SSTransactionDecoded txHex={tx.hex} />
              ) : (
                <SSText>-</SSText>
              )}
            </SSVStack>

            {/* Inputs — matches SSTransactionVinList style */}
            {tx.inputs.map((inp, i) => {
              const inputFiat =
                typeof inp.value === 'number'
                  ? formatSatsFiatLabel(
                      inp.value,
                      btcPrice,
                      fiatCurrency,
                      showCurrentFiat
                    )
                  : null

              return (
                <SSVStack key={i} style={styles.sectionWithTopPadding}>
                  <SSSeparator color="gradient" />
                  <SSText size="lg">
                    {t('transaction.input.title')} {i}
                  </SSText>
                  {inp.isCoinbase ? (
                    <SSText color="muted">{tn('coinbaseInput')}</SSText>
                  ) : (
                    <>
                      {typeof inp.value === 'number' ? (
                        <SatsAmount sats={inp.value} fiatLabel={inputFiat} />
                      ) : null}
                      {inp.address ? (
                        <SSVStack gap="none">
                          <SSText color="muted">{t('bitcoin.address')}</SSText>
                          <SSAddressDisplay
                            address={inp.address}
                            variant="bare"
                          />
                        </SSVStack>
                      ) : null}
                      <SSVStack gap="none">
                        <SSText color="muted">
                          {t('transaction.input.previousOutput.transaction')}
                        </SSText>
                        <SSClipboardCopy text={inp.prevTxid}>
                          <SSText type="mono" size="md">
                            {inp.prevTxid}
                          </SSText>
                        </SSClipboardCopy>
                      </SSVStack>
                      <SSVStack gap="none">
                        <SSText color="muted">
                          {t('transaction.input.previousOutput.vout')}
                        </SSText>
                        <SSText size="lg">{inp.prevVout}</SSText>
                      </SSVStack>
                    </>
                  )}
                  <SSVStack gap="none">
                    <SSText color="muted">
                      {t('transaction.input.sequence')}
                    </SSText>
                    <SSText size="lg">
                      {`0x${inp.sequence.toString(16).padStart(8, '0')}`}
                    </SSText>
                  </SSVStack>
                  {inp.witness.length > 0 ? (
                    <SSVStack gap="none">
                      <SSText color="muted">
                        {tn('witness', { count: inp.witness.length })}
                      </SSText>
                      {inp.witness.map((w, wi) => (
                        <SSClipboardCopy key={wi} text={w}>
                          <SSText type="mono" size="xxs">
                            {w}
                          </SSText>
                        </SSClipboardCopy>
                      ))}
                    </SSVStack>
                  ) : null}
                </SSVStack>
              )
            })}

            {/* Outputs — matches SSTransactionVoutList style */}
            {tx.outputs.map((out) => {
              const specialTag = specialOutputTag(
                classifySpecialOutput(out.script)
              )
              const outputFiat =
                specialTag && out.value <= 0
                  ? null
                  : formatSatsFiatLabel(
                      out.value,
                      btcPrice,
                      fiatCurrency,
                      showCurrentFiat
                    )

              return (
                <SSVStack key={out.index} style={styles.sectionWithTopPadding}>
                  <SSSeparator color="gradient" />
                  <SSText size="lg">
                    {t('transaction.output.title')} {out.index}
                  </SSText>
                  {specialTag ? (
                    <SSVStack gap="none">
                      <SSText color="muted">{t('common.type')}</SSText>
                      <SSText size="lg">{specialTag}</SSText>
                    </SSVStack>
                  ) : null}
                  <SatsAmount sats={out.value} fiatLabel={outputFiat} />
                  {out.address ? (
                    <SSVStack gap="none">
                      <SSText color="muted">{t('bitcoin.address')}</SSText>
                      <SSAddressDisplay address={out.address} variant="bare" />
                    </SSVStack>
                  ) : null}
                  <SSVStack>
                    <SSText color="muted">{tn('script')}</SSText>
                    <SSClipboardCopy text={out.script}>
                      <SSText type="mono" size="xxs">
                        {out.script}
                      </SSText>
                    </SSClipboardCopy>
                  </SSVStack>
                </SSVStack>
              )
            })}
          </>
        )}
      </SSVStack>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  amountRow: { alignItems: 'baseline', width: 'auto' },
  closeButtonContainer: {
    bottom: 0,
    paddingHorizontal: 16,
    position: 'absolute',
    width: '100%'
  },
  container: {
    flexDirection: 'column',
    flexGrow: 1,
    justifyContent: 'space-between',
    padding: 20
  },
  errorContainer: {
    alignItems: 'stretch',
    gap: 16,
    paddingVertical: 60,
    width: '100%'
  },
  externalSource: { color: Colors.gray[500] },
  flex: { flex: 1 },
  header: { alignItems: 'center' },
  headerAmount: { alignItems: 'center', marginTop: 16 },
  headerAmountRow: { alignItems: 'baseline', width: 'auto' },
  headerMetaRow: {
    alignItems: 'baseline',
    flexWrap: 'wrap',
    justifyContent: 'center'
  },
  headerTitle: { alignItems: 'center' },
  loadingContainer: { alignItems: 'center', gap: 16, paddingVertical: 60 },
  loadingPhase: { opacity: 0.6 },
  sectionWithTopPadding: { paddingTop: 50 },
  serverUrl: { color: Colors.gray[500], opacity: 0.9 },
  txidContent: { flex: 1 },
  txidSection: { alignItems: 'flex-start' }
})
