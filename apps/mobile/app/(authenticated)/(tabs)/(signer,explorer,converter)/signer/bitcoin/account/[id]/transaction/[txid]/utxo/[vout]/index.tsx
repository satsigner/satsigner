import { LinearGradient } from 'expo-linear-gradient'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useMemo } from 'react'
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { useShallow } from 'zustand/react/shallow'

import SSAddressDisplay from '@/components/SSAddressDisplay'
import SSBubbleChart from '@/components/SSBubbleChart'
import SSButton from '@/components/SSButton'
import SSDetailsList from '@/components/SSDetailsList'
import SSDiscardDraftModal from '@/components/SSDiscardDraftModal'
import SSLabelDetails from '@/components/SSLabelDetails'
import SSScriptDecoded from '@/components/SSScriptDecoded'
import SSSeparator from '@/components/SSSeparator'
import SSText from '@/components/SSText'
import SSTransactionChart from '@/components/SSTransactionChart'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import useGetAccountTransactionOutput from '@/hooks/useGetAccountTransactionOutput'
import { useUtxoSpend } from '@/hooks/useUtxoSpend'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useChartSettingStore } from '@/store/chartSettings'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import type { UtxoSearchParams } from '@/types/navigation/searchParams'
import { getAccountAddressSets } from '@/utils/address'
import { satsToFiat } from '@/utils/fiat'
import {
  formatDate,
  formatMaskedFiat,
  formatMaskedNumber
} from '@/utils/format'
import {
  buildKnownTxIds,
  buildOutpointLabelsByRef,
  buildSpendingTxIdsByOutpoint,
  buildTxLabelsById
} from '@/utils/sankeyInputLabel'
import { buildOwnedOutpoints } from '@/utils/sankeyInputOwnership'
import { getUtxoOutpoint } from '@/utils/utxo'
import type { UtxoSpendStatus } from '@/utils/utxoList'
import { getUtxoSpendStatus } from '@/utils/utxoList'

const EMPTY_ADDRESS_SET = new Set<string>()

const SPEND_STATUS_LABEL_KEYS: Record<UtxoSpendStatus, string> = {
  excluded: 'utxo.exclude.badge',
  spent: 'transaction.build.spent',
  unspent: 'transaction.build.unspent'
}

type UtxoDetailsProps = {
  accountId: string
  onPressAddress: () => void
  onPressTx: () => void
  onSpendUtxo: () => void
  spendStatus?: UtxoSpendStatus
  ownAddresses?: Set<string>
  internalAddresses?: Set<string>
  unspentOutpoints?: Set<string>
  ownedOutpoints?: ReadonlySet<string>
  txLabelsById?: Map<string, string>
  knownTxIds?: ReadonlySet<string>
  spendingTxIdsByOutpoint?: Map<string, string>
  outpointLabelsByRef?: Map<string, string>
  tx?: Transaction
  utxo?: Utxo
  addressIndex?: number
}

function UtxoDetails({
  accountId,
  onPressAddress,
  onPressTx,
  onSpendUtxo,
  spendStatus,
  ownAddresses = EMPTY_ADDRESS_SET,
  internalAddresses = EMPTY_ADDRESS_SET,
  unspentOutpoints,
  ownedOutpoints,
  txLabelsById,
  knownTxIds,
  spendingTxIdsByOutpoint,
  outpointLabelsByRef,
  tx,
  utxo,
  addressIndex,
  allAccountUtxos
}: UtxoDetailsProps & { allAccountUtxos: Utxo[] }) {
  const { btcPrice, fiatCurrency, fiatEnabled, privacyMode } =
    useDisplayPreferences()

  const txid = tx?.id ?? ''
  const blockHeight = tx?.blockHeight ? tx.blockHeight.toString() : ''
  const blockTime = tx?.timestamp ? formatDate(tx.timestamp) : ''
  const vout = utxo ? utxo.vout.toString() : ''
  const value = utxo?.value ? formatMaskedNumber(utxo.value, privacyMode) : ''
  const fiatValue = utxo?.value
    ? `${formatMaskedFiat(satsToFiat(utxo.value, btcPrice, fiatEnabled), privacyMode)} ${fiatCurrency}`
    : ''

  const [showTransactionFlowChart, showUtxoFlowChart] = useChartSettingStore(
    useShallow((state) => [
      state.showTransactionFlowChart,
      state.showUtxoFlowChart
    ])
  )

  const { width, height } = useWindowDimensions()
  const CHART_VERTICAL_PADDING = 40
  const GRAPH_HEIGHT = height * 0.44 + CHART_VERTICAL_PADDING * 2
  const GRAPH_WIDTH = width

  const currentUtxoInputs = useMemo(() => {
    if (!utxo) {
      return []
    }
    return [utxo]
  }, [utxo])

  return (
    <ScrollView>
      {utxo && allAccountUtxos.length > 0 && showUtxoFlowChart && (
        <>
          <View>
            <GestureHandlerRootView style={{ flex: 1 }}>
              <SSBubbleChart
                utxos={allAccountUtxos}
                canvasSize={{ height: GRAPH_HEIGHT, width: GRAPH_WIDTH }}
                inputs={currentUtxoInputs}
                dimUnselected
                privacyMode={privacyMode}
                onPress={({ txid, vout }: Utxo) =>
                  router.navigate(
                    `/signer/bitcoin/account/${accountId}/transaction/${txid}/utxo/${vout}`
                  )
                }
              />
            </GestureHandlerRootView>
            <View
              style={{
                height: 60,
                pointerEvents: 'none',
                position: 'absolute',
                top: 0,
                width: '100%'
              }}
            >
              <LinearGradient
                style={{ height: 60, width: '100%' }}
                locations={[0, 0.4, 0.7, 1]}
                colors={['#0A0A0AFF', '#0A0A0AE0', '#0A0A0A80', '#0A0A0A00']}
              />
            </View>
          </View>
          <SSSeparator color="gradient" />
        </>
      )}
      <SSVStack gap="lg" style={[styles.innerContainer, styles.outerContainer]}>
        <SSLabelDetails
          label={utxo?.label || ''}
          onPress={() =>
            router.navigate(
              `/signer/bitcoin/account/${accountId}/transaction/${txid}/utxo/${vout}/label`
            )
          }
          header={t('utxo.label')}
          privacyMode={privacyMode}
        />
        <SSSeparator color="gradient" />
        <SSVStack>
          <SSVStack gap="sm">
            <SSHStack gap="xs" style={{ alignItems: 'baseline' }}>
              <SSText weight="bold" uppercase>
                {t('utxo.address')}
              </SSText>
              {typeof addressIndex === 'number' && (
                <SSText
                  color="muted"
                  size="sm"
                  style={{ fontWeight: 'normal' }}
                >
                  ({addressIndex})
                </SSText>
              )}
            </SSHStack>
            <SSAddressDisplay address={utxo?.addressTo || '-'} />
            <SSButton
              variant="outline"
              label={t('utxo.viewAddress')}
              onPress={onPressAddress}
              disabled={!utxo?.addressTo || utxo.addressTo === '-'}
            />
          </SSVStack>
          <SSSeparator color="gradient" />
          <SSVStack gap="sm">
            <SSText weight="bold" uppercase>
              {t('transaction.id')}
            </SSText>
            <SSAddressDisplay address={txid} />
          </SSVStack>
          {tx && showTransactionFlowChart && (
            <>
              <SSSeparator color="gradient" />
              <SSVStack gap="sm">
                <SSText uppercase weight="bold" size="md">
                  {t('transaction.details.chart')}
                </SSText>
                <SSTransactionChart
                  transaction={tx}
                  ownAddresses={ownAddresses}
                  internalAddresses={internalAddresses}
                  unspentOutpoints={unspentOutpoints}
                  ownedOutpoints={ownedOutpoints}
                  txLabelsById={txLabelsById}
                  knownTxIds={knownTxIds}
                  spendingTxIdsByOutpoint={spendingTxIdsByOutpoint}
                  outpointLabelsByRef={outpointLabelsByRef}
                  selectedOutputIndex={utxo?.vout}
                  dimUnselected
                  scale={0.9}
                  privacyMode={privacyMode}
                  onOpenLinkedTx={(linkedTxId) =>
                    router.push(
                      `/signer/bitcoin/account/${accountId}/transaction/${linkedTxId}`
                    )
                  }
                />
                <SSButton
                  variant="outline"
                  label={t('utxo.viewTransaction')}
                  onPress={onPressTx}
                />
              </SSVStack>
            </>
          )}
          <SSSeparator color="gradient" />
          <SSDetailsList
            columns={2}
            items={[
              [t('common.date'), blockTime],
              [t('bitcoin.block'), blockHeight],
              [t('common.value'), value],
              [t('common.valueFiat'), fiatValue],
              [t('utxo.outputIndex'), vout],
              [
                t('utxo.status'),
                spendStatus
                  ? t(SPEND_STATUS_LABEL_KEYS[spendStatus])
                  : undefined
              ]
            ]}
          />
          <SSSeparator color="gradient" />
          <SSVStack>
            <SSText weight="bold" uppercase>
              {t('utxo.lockingScript')}
            </SSText>
            <SSScriptDecoded script={utxo?.script || []} />
          </SSVStack>
          {spendStatus === 'unspent' ? (
            <>
              <SSSeparator color="gradient" />
              <SSButton
                variant="secondary"
                label={t('utxo.spend')}
                onPress={onSpendUtxo}
              />
            </>
          ) : null}
        </SSVStack>
      </SSVStack>
    </ScrollView>
  )
}

function UtxoDetailsPage() {
  const { id: accountId, txid, vout } = useLocalSearchParams<UtxoSearchParams>()

  const account = useAccountsStore((state) =>
    state.accounts.find((account) => account.id === accountId)
  )

  const tx = account?.transactions.find((tx) => tx.id === txid)

  const utxo = useGetAccountTransactionOutput(accountId, txid, Number(vout))

  const addressIndex = (() => {
    if (!account || !utxo?.addressTo) {
      return undefined
    }
    const idx = account.addresses.findIndex(
      (a) => (a.address || '').trim() === (utxo.addressTo || '').trim()
    )
    if (idx === -1) {
      return undefined
    }
    const addressEntry = account.addresses[idx]
    return addressEntry?.index ?? idx
  })()

  const allAccountUtxos = account?.utxos || []
  const { ownAddresses, internalAddresses } = useMemo(
    () => getAccountAddressSets(account?.addresses ?? []),
    [account?.addresses]
  )
  const unspentOutpoints = useMemo(
    () => new Set(account?.utxos.map(getUtxoOutpoint)),
    [account?.utxos]
  )
  const txLabelsById = useMemo(
    () => buildTxLabelsById(account?.transactions),
    [account?.transactions]
  )
  const knownTxIds = useMemo(
    () => buildKnownTxIds(account?.transactions),
    [account?.transactions]
  )
  const spendingTxIdsByOutpoint = useMemo(
    () => buildSpendingTxIdsByOutpoint(account?.transactions),
    [account?.transactions]
  )
  const outpointLabelsByRef = useMemo(
    () => buildOutpointLabelsByRef(account ?? {}),
    [account]
  )
  const ownedOutpoints = useMemo(
    () =>
      buildOwnedOutpoints({
        addresses: account?.addresses,
        transactions: account?.transactions,
        utxos: account?.utxos
      }),
    [account?.addresses, account?.transactions, account?.utxos]
  )
  const {
    cancelSpend,
    confirmSpend,
    confirmingSpend,
    draftSigned,
    requestSpend
  } = useUtxoSpend(accountId)
  const spendStatus =
    account && utxo
      ? getUtxoSpendStatus(account, utxo, ownedOutpoints)
      : undefined

  function navigateToTx() {
    if (!accountId || !txid) {
      return
    }
    router.navigate(`/signer/bitcoin/account/${accountId}/transaction/${txid}`)
  }

  function navigateToAddress() {
    if (!accountId || !utxo || !utxo.addressTo || utxo.addressTo === '-') {
      return
    }
    router.navigate(
      `/signer/bitcoin/account/${accountId}/address/${utxo.addressTo}`
    )
  }

  function handleSpendUtxo() {
    if (!utxo) {
      return
    }
    requestSpend(utxo)
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('utxo.details.title')}</SSText>
          )
        }}
      />
      <View style={{ flex: 1 }}>
        <UtxoDetails
          accountId={accountId || ''}
          onPressAddress={navigateToAddress}
          onPressTx={navigateToTx}
          onSpendUtxo={handleSpendUtxo}
          spendStatus={spendStatus}
          ownAddresses={ownAddresses}
          internalAddresses={internalAddresses}
          unspentOutpoints={unspentOutpoints}
          ownedOutpoints={ownedOutpoints}
          txLabelsById={txLabelsById}
          knownTxIds={knownTxIds}
          spendingTxIdsByOutpoint={spendingTxIdsByOutpoint}
          outpointLabelsByRef={outpointLabelsByRef}
          tx={tx}
          utxo={utxo}
          addressIndex={addressIndex}
          allAccountUtxos={allAccountUtxos}
        />
      </View>
      <SSDiscardDraftModal
        visible={confirmingSpend}
        draftSigned={draftSigned}
        confirmLabel={t('utxo.spendDiscardDraft')}
        onConfirm={confirmSpend}
        onCancel={cancelSpend}
      />
    </>
  )
}

const styles = StyleSheet.create({
  innerContainer: {
    flexDirection: 'column',
    flexGrow: 1,
    justifyContent: 'space-between'
  },
  outerContainer: {
    padding: 20
  }
})

export { UtxoDetailsPage as default, UtxoDetails, UtxoDetailsPage }
