import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View
} from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { useShallow } from 'zustand/react/shallow'

import { SSIconBubbles, SSIconList } from '@/components/icons'
import SSAddressDisplay from '@/components/SSAddressDisplay'
import SSAddressExposureCard from '@/components/SSAddressExposureCard'
import SSBackendSourceLabel from '@/components/SSBackendSourceLabel'
import SSBubbleChart from '@/components/SSBubbleChart'
import SSButton from '@/components/SSButton'
import SSDetailsList from '@/components/SSDetailsList'
import SSExplorerAddressTransactions from '@/components/SSExplorerAddressTransactions'
import SSExplorerCapabilityBanner from '@/components/SSExplorerCapabilityBanner'
import SSIconButton from '@/components/SSIconButton'
import SSLoader from '@/components/SSLoader'
import SSSeparator from '@/components/SSSeparator'
import SSStyledSatText from '@/components/SSStyledSatText'
import SSText from '@/components/SSText'
import { getExplorerExampleAddress } from '@/constants/explorerExamples'
import { PRIVACY_MASK } from '@/constants/privacy'
import { FIAT_DATA_SETTINGS_ROUTE } from '@/constants/routes'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useExplorerAddress } from '@/hooks/useExplorerAddress'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t, tn as _tn } from '@/locales'
import { useBlockchainStore } from '@/store/blockchain'
import { useSettingsStore } from '@/store/settings'
import { Colors, Layout } from '@/styles'
import type { ExplorerAddressUtxo } from '@/types/explorer/address'
import type { Utxo } from '@/types/models/Utxo'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'
import { analyzeExplorerAddressExposure } from '@/utils/addressExposure'
import { formatExplorerBackendSource } from '@/utils/explorerCapabilities'
import { formatMaskedSats } from '@/utils/format'
import { resolveExplorerAddressParam } from '@/utils/parse'

const tn = _tn('explorer.address')

const EMPTY_UTXO_SELECTION: Utxo[] = []
const UTXO_BUBBLE_CHART_HEIGHT = 280
const TOGGLE_ICON_SIZE = 16
const LOADER_SIZE = 80
const SCREEN_PADDING = 20
const SCREEN_HORIZONTAL_PADDING = SCREEN_PADDING * 2

type UtxoView = 'bubbles' | 'list'

type UtxoRowProps = Pick<
  DisplayPreferences,
  'currencyUnit' | 'privacyMode' | 'useZeroPadding'
> & {
  utxo: ExplorerAddressUtxo
}

function navigateToExplorerTx(txid: string) {
  router.push(`/explorer/transaction/${txid}`)
}

function handleUtxoBubblePress(utxo: Utxo) {
  navigateToExplorerTx(utxo.txid)
}

function toChartUtxos(utxos: ExplorerAddressUtxo[]): Utxo[] {
  return utxos.map((utxo) => ({
    keychain: 'external',
    txid: utxo.txid,
    value: utxo.value,
    vout: utxo.vout
  }))
}

function UtxoRow({
  currencyUnit,
  privacyMode,
  useZeroPadding,
  utxo
}: UtxoRowProps) {
  function openTx() {
    navigateToExplorerTx(utxo.txid)
  }

  return (
    <Pressable onPress={openTx} style={styles.listItem}>
      <SSText type="mono" size="xs">
        {utxo.txid.slice(0, 12)}…:{utxo.vout}
      </SSText>
      <SSText size="sm">
        {formatMaskedSats(
          utxo.value,
          privacyMode,
          currencyUnit,
          useZeroPadding
        )}
      </SSText>
    </Pressable>
  )
}

export default function ExplorerAddressDetail() {
  const display = useDisplayPreferences()
  const { address: addressParam } = useLocalSearchParams<{
    address: string
  }>()
  const resolvedAddress = resolveExplorerAddressParam(addressParam)
  const example = getExplorerExampleAddress(resolvedAddress)
  const { width: windowWidth } = useWindowDimensions()
  const [utxoView, setUtxoView] = useState<UtxoView>('bubbles')

  const [selectedNetwork, configs] = useBlockchainStore(
    useShallow((state) => [state.selectedNetwork, state.configs])
  )
  const flagTaprootExposure = useSettingsStore(
    (state) => state.flagTaprootExposure
  )
  const { server } = configs[selectedNetwork]
  const sourceLabel = `${server.name} (${server.backend})`

  const {
    data,
    isLoading,
    isError,
    addressNetworkMatch,
    capability,
    loadFromMempool,
    needsMempool,
    useMempool
  } = useExplorerAddress(resolvedAddress)
  const invalidAddressMessage =
    addressNetworkMatch === 'otherNetwork' ? tn('otherNetwork') : tn('invalid')
  const capabilityWhy = capability.whyKey ? t(capability.whyKey) : tn('loadWhy')
  const capabilityFix = capability.fixKey ? t(capability.fixKey) : tn('loadFix')

  const displaySourceLabel = useMempool
    ? 'mempool.space'
    : data
      ? formatExplorerBackendSource(server.name, server.backend)
      : sourceLabel

  const totalBalance = data ? Math.max(0, data.confirmed + data.unconfirmed) : 0
  const exposureAnalysis = data
    ? analyzeExplorerAddressExposure(
        {
          address: data.address,
          balance: totalBalance,
          fundedCount: data.fundedTxoCount,
          spentCount: data.spentTxoCount,
          txCount: data.txids.length,
          utxoCount: data.utxos.length
        },
        { taprootExposed: flagTaprootExposure }
      )
    : null
  const chartUtxos = data ? toChartUtxos(data.utxos) : []
  const bubbleCanvasWidth = Math.max(0, windowWidth - SCREEN_HORIZONTAL_PADDING)

  function toggleUtxoView() {
    setUtxoView((prev) => (prev === 'list' ? 'bubbles' : 'list'))
  }

  function handleVerifyMessagePress() {
    if (!resolvedAddress) {
      return
    }
    router.push(`/explorer/address/${resolvedAddress}/verifyMessage`)
  }

  return (
    <ScrollView>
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
                {tn('detailsTitle')}
              </SSText>
            </SSVStack>
          )
        }}
      />
      <SSVStack style={styles.container}>
        {addressNetworkMatch !== 'match' ? (
          <SSText color="muted" center style={styles.errorContainer}>
            {invalidAddressMessage}
          </SSText>
        ) : null}

        {needsMempool ? (
          <SSVStack gap="sm" style={styles.errorContainer} widthFull>
            <SSExplorerCapabilityBanner
              why={capabilityWhy}
              fix={capabilityFix}
              onLoad={loadFromMempool}
              loading={isLoading}
            />
          </SSVStack>
        ) : null}

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <SSLoader size={LOADER_SIZE} />
          </View>
        ) : null}

        {isError && !isLoading ? (
          <SSVStack gap="sm" style={styles.errorContainer} widthFull>
            <SSText color="muted" center>
              {useMempool ? tn('mempoolLoadError') : tn('notFound')}
            </SSText>
            {!useMempool ? (
              <>
                <SSBackendSourceLabel label={sourceLabel} mono />
                <SSText size="xxs" type="mono" center style={styles.serverUrl}>
                  {server.url}
                </SSText>
                <SSExplorerCapabilityBanner
                  why={capabilityWhy}
                  fix={capabilityFix}
                  onLoad={loadFromMempool}
                  loading={isLoading}
                />
              </>
            ) : null}
          </SSVStack>
        ) : null}

        {data ? (
          <>
            <SSVStack gap="none" style={styles.header}>
              <SSVStack gap="xs" style={styles.headerAmount}>
                <SSHStack gap="xs" style={styles.headerAmountRow}>
                  {display.privacyMode ? (
                    <SSText size="3xl" weight="light">
                      {PRIVACY_MASK}
                    </SSText>
                  ) : (
                    <SSStyledSatText
                      amount={totalBalance}
                      currency={display.currencyUnit}
                      decimals={0}
                      noColor
                      useZeroPadding={display.useZeroPadding}
                      weight="light"
                    />
                  )}
                  <SSText color="muted">
                    {display.currencyUnit === 'btc'
                      ? t('bitcoin.btc')
                      : t('bitcoin.sats')}
                  </SSText>
                </SSHStack>
              </SSVStack>
              <SSHStack gap="xs">
                <SSText>
                  {data.utxos.length}{' '}
                  {data.utxos.length === 1
                    ? t('bitcoin.utxo').toLowerCase()
                    : t('bitcoin.utxos').toLowerCase()}
                </SSText>
                <SSText color="muted">·</SSText>
                <SSText>
                  {data.txids.length}{' '}
                  {data.txids.length === 1
                    ? t('bitcoin.transaction').toLowerCase()
                    : t('bitcoin.transactions').toLowerCase()}
                </SSText>
              </SSHStack>
            </SSVStack>

            <SSDetailsList
              columns={2}
              headerSize="sm"
              textSize="md"
              uppercase={false}
              items={[
                [
                  tn('confirmed'),
                  formatMaskedSats(
                    data.confirmed,
                    display.privacyMode,
                    display.currencyUnit,
                    display.useZeroPadding
                  )
                ],
                [
                  tn('unconfirmed'),
                  formatMaskedSats(
                    data.unconfirmed,
                    display.privacyMode,
                    display.currencyUnit,
                    display.useZeroPadding
                  )
                ],
                [tn('utxoCount'), data.utxos.length.toString()],
                [tn('txCount'), data.txids.length.toString()]
              ]}
            />

            {exposureAnalysis ? (
              <SSAddressExposureCard analysis={exposureAnalysis} />
            ) : null}

            <SSSeparator color="gradient" />

            <SSHStack justifyBetween style={styles.addressSection}>
              <SSVStack gap="sm" style={styles.addressContent}>
                <SSText uppercase color="muted">
                  {tn('address')}
                </SSText>
                <SSAddressDisplay address={data.address} variant="bare" />
                <SSBackendSourceLabel
                  label={displaySourceLabel}
                  isExternal={useMempool}
                />
                <SSButton
                  label={t('address.details.verifyMessage')}
                  variant="subtle"
                  onPress={handleVerifyMessagePress}
                />
              </SSVStack>
            </SSHStack>

            <SSSeparator color="gradient" />

            <SSVStack gap="sm" style={styles.sectionWithTopPadding}>
              <SSHStack justifyBetween>
                <SSText size="lg">{tn('utxos')}</SSText>
                {data.utxos.length > 0 ? (
                  <SSIconButton onPress={toggleUtxoView}>
                    {utxoView === 'list' ? (
                      <SSIconBubbles
                        height={TOGGLE_ICON_SIZE}
                        width={TOGGLE_ICON_SIZE}
                      />
                    ) : (
                      <SSIconList
                        height={TOGGLE_ICON_SIZE}
                        width={TOGGLE_ICON_SIZE}
                      />
                    )}
                  </SSIconButton>
                ) : null}
              </SSHStack>

              {data.utxos.length === 0 ? (
                <SSText color="muted" size="sm">
                  {tn('noUtxos')}
                </SSText>
              ) : utxoView === 'bubbles' ? (
                <GestureHandlerRootView style={styles.bubbleChart}>
                  <SSBubbleChart
                    utxos={chartUtxos}
                    canvasSize={{
                      height: UTXO_BUBBLE_CHART_HEIGHT,
                      width: bubbleCanvasWidth
                    }}
                    inputs={EMPTY_UTXO_SELECTION}
                    onPress={handleUtxoBubblePress}
                    privacyMode={display.privacyMode}
                  />
                </GestureHandlerRootView>
              ) : (
                <SSVStack gap="none">
                  {data.utxos.map((utxo) => (
                    <UtxoRow
                      key={`${utxo.txid}:${utxo.vout}`}
                      currencyUnit={display.currencyUnit}
                      privacyMode={display.privacyMode}
                      useZeroPadding={display.useZeroPadding}
                      utxo={utxo}
                    />
                  ))}
                </SSVStack>
              )}
            </SSVStack>

            <SSExplorerAddressTransactions
              {...display}
              address={data.address}
              txids={data.txids}
              heightByTxid={data.heightByTxid}
              preferMempool={useMempool}
              onOpenTransaction={(txid) =>
                router.push(`/explorer/transaction/${txid}`)
              }
              onOpenFiatSettings={() =>
                router.navigate(FIAT_DATA_SETTINGS_ROUTE)
              }
            />
          </>
        ) : null}
      </SSVStack>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  addressContent: { flex: 1 },
  addressSection: { alignItems: 'flex-start' },
  bubbleChart: {
    height: UTXO_BUBBLE_CHART_HEIGHT,
    width: '100%'
  },
  container: {
    flexDirection: 'column',
    flexGrow: 1,
    justifyContent: 'space-between',
    padding: SCREEN_PADDING
  },
  errorContainer: {
    alignItems: 'stretch',
    gap: Layout.vStack.gap.md,
    paddingVertical: 60,
    width: '100%'
  },
  externalSource: { color: Colors.gray[500] },
  header: { alignItems: 'center' },
  headerAmount: { alignItems: 'center', marginTop: Layout.vStack.gap.md },
  headerAmountRow: { alignItems: 'baseline', width: 'auto' },
  headerTitle: { alignItems: 'center' },
  listItem: {
    borderTopColor: Colors.gray[800],
    borderTopWidth: 1,
    gap: 4,
    paddingVertical: 10
  },
  loadingContainer: {
    alignItems: 'center',
    gap: Layout.vStack.gap.md,
    paddingVertical: 60
  },
  sectionWithTopPadding: { paddingTop: 24 },
  serverUrl: { color: Colors.gray[500], opacity: 0.9 }
})
