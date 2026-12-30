import { FlashList } from '@shopify/flash-list'
import {
  Redirect,
  router,
  Stack,
  useLocalSearchParams,
  useRouter
} from 'expo-router'
import { useFocusEffect } from 'expo-router/react-navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Dispatch, ReactNode } from 'react'
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View
} from 'react-native'
import { Psbt } from 'react-native-bdk-sdk'
import Animated, {
  Easing,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'
import { TabView } from 'react-native-tab-view'
import type { SceneRendererProps } from 'react-native-tab-view'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { getLastUnusedAddressFromWallet } from '@/api/bdk'
import { getWalletAddresses } from '@/api/bdkWalletMappers'
import {
  SSIconBubbles,
  SSIconChartSettings,
  SSIconChatBubble,
  SSIconCollapse,
  SSIconExclude,
  SSIconExpand,
  SSIconEyeOn,
  SSIconFilter,
  SSIconHistoryChart,
  SSIconKeys,
  SSIconList,
  SSIconLock,
  SSIconMenu,
  SSIconRefresh,
  SSIconSearch,
  SSIconTable
} from '@/components/icons'
import SSAccountPasswordPrompt from '@/components/SSAccountPasswordPrompt'
import SSActionButton from '@/components/SSActionButton'
import { AddressCard } from '@/components/SSAddressCard'
import SSAddressDisplay from '@/components/SSAddressDisplay'
import SSAddressExposureBanner from '@/components/SSAddressExposureBanner'
import SSAmountDisplay from '@/components/SSAmountDisplay'
import SSBalanceChangeBar from '@/components/SSBalanceChangeBar'
import SSBlockFeePriceRow from '@/components/SSBlockFeePriceRow'
import SSBubbleChart from '@/components/SSBubbleChart'
import SSButton from '@/components/SSButton'
import SSButtonActionsGroup from '@/components/SSButtonActionsGroup'
import SSCameraModal from '@/components/SSCameraModal'
import SSConnectionStatusIndicator from '@/components/SSConnectionStatusIndicator'
import SSExposureBadge from '@/components/SSExposureBadge'
import SSHistoryChart from '@/components/SSHistoryChart'
import SSIconButton from '@/components/SSIconButton'
import SSLoader from '@/components/SSLoader'
import SSModal from '@/components/SSModal'
import SSNFCModal from '@/components/SSNFCModal'
import SSPaste from '@/components/SSPaste'
import SSPressable from '@/components/SSPressable'
import SSSeparator from '@/components/SSSeparator'
import SSSortDirectionToggle from '@/components/SSSortDirectionToggle'
import SSStyledSatText from '@/components/SSStyledSatText'
import SSSyncDetailsModal from '@/components/SSSyncDetailsModal'
import SSSyncTicker from '@/components/SSSyncTicker'
import SSText from '@/components/SSText'
import SSTransactionCard from '@/components/SSTransactionCard'
import SSTransactionTypeIcon from '@/components/SSTransactionTypeIcon'
import SSUtxoCard from '@/components/SSUtxoCard'
import SSUtxoListControlsModal from '@/components/SSUtxoListControlsModal'
import { SATS_PER_BITCOIN } from '@/constants/btc'
import {
  HEADER_CHROME_EDGE_NUDGE,
  HEADER_CHROME_HIT_BOX
} from '@/constants/headerChrome'
import { PRIVACY_MASK } from '@/constants/privacy'
import { MS_PER_SECOND } from '@/constants/time'
import { useAccountPasswordPrompt } from '@/hooks/useAccountPasswordPrompt'
import { useBitcoinContentHandler } from '@/hooks/useBitcoinContentHandler'
import { useContentHandler } from '@/hooks/useContentHandler'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useFiatData } from '@/hooks/useFiatData'
import useGetAccountAddress from '@/hooks/useGetAccountAddress'
import useGetAccountWallet, {
  useAccountWalletReload
} from '@/hooks/useGetAccountWallet'
import { useHistoryChartDisplay } from '@/hooks/useHistoryChartDisplay'
import { useNetworkInfo } from '@/hooks/useNetworkInfo'
import { useNow } from '@/hooks/useNow'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import useSyncAccountWithAddress from '@/hooks/useSyncAccountWithAddress'
import useSyncAccountWithWallet from '@/hooks/useSyncAccountWithWallet'
import useVerifyConnection from '@/hooks/useVerifyConnection'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useAccountVaultSessionStore } from '@/store/accountVaultSession'
import { useArkStore } from '@/store/ark'
import { useBlockchainStore } from '@/store/blockchain'
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { useUtxoListControlsStore } from '@/store/utxoListControls'
import { Colors, Layout, Sizes, Typography } from '@/styles'
import { addressTableStyles } from '@/styles/addressTable'
import type { Direction } from '@/types/logic/sort'
import type { Account } from '@/types/models/Account'
import type { Address } from '@/types/models/Address'
import type { FeeReplacementKind } from '@/types/models/FeeReplacement'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import type { PayjoinSession } from '@/types/payjoin'
import {
  getAccountBalance,
  getAccountSpendableUtxoCount,
  getAccountTotalBalance,
  isAutoSyncDue
} from '@/utils/account'
import {
  getReceiveAddressCount,
  withWalletAddresses
} from '@/utils/accountAddresses'
import { lockAccountVaultFlow } from '@/utils/accountPasswordFlow'
import { isTransactionHistoryLoading } from '@/utils/accountSync'
import {
  analyzeAccountExposure,
  getActiveAddressExposureFilter,
  matchesAddressExposureFilter
} from '@/utils/addressExposure'
import type {
  AddressExposureAnalysis,
  AddressExposureFilter
} from '@/utils/addressExposure'
import { getAutomaticTagsByTxid } from '@/utils/automaticTags'
import { appNetworkToBdkNetwork } from '@/utils/bitcoin'
import {
  getDraftIoCounts,
  getDraftLabel,
  getDraftPaymentAmount,
  getDraftResumeStep
} from '@/utils/draftSelection'
import type { DraftResumeStep } from '@/utils/draftSelection'
import { toggleUtxoExcluded } from '@/utils/excludeUtxo'
import { getFeeReplacementOptions } from '@/utils/feeReplacement'
import { satsToFiat } from '@/utils/fiat'
import {
  formatAddress,
  formatDate,
  formatFiatPrice,
  formatNumber
} from '@/utils/format'
import { nostrSyncService } from '@/utils/nostrSyncService'
import { parseLabel } from '@/utils/parse'
import { formatPayjoinExpiringLabel } from '@/utils/payjoinExpiry'
import { isPayjoinSuccess } from '@/utils/payjoinSessionStatus'
import { parsePayjoinUri } from '@/utils/payjoinUri'
import { buildOwnedOutpoints } from '@/utils/sankeyInputOwnership'
import {
  createScanThroughputTracker,
  formatBlocksPerSec,
  formatScanDuration
} from '@/utils/scanThroughput'
import type { ScanThroughput } from '@/utils/scanThroughput'
import { sortAddressesByIndex, sortTransactions } from '@/utils/sort'
import type { TransactionSortField } from '@/utils/sort'
import {
  lastFullCheckLabel,
  lastSyncedLabel,
  syncTickerLabels
} from '@/utils/syncLabels'
import { getUtxoOutpoint, sumUtxoValues } from '@/utils/utxo'
import {
  applyUtxoDenylist,
  DEFAULT_UTXO_LIST_FILTER,
  isUtxoExcluded,
  prepareUtxoList
} from '@/utils/utxoList'
import type {
  UtxoKeychainFilter,
  UtxoLabelFilter,
  UtxoListFilter,
  UtxoScriptFilter,
  UtxoSortField,
  UtxoTagFilter
} from '@/utils/utxoList'
import {
  groupDisplayTitle,
  UTXO_SORT_FIELDS,
  utxoSortFieldLabel
} from '@/utils/utxoListUi'
import {
  annotateTransactionsWithWalletOwnership,
  getTransactionRunningBalances
} from '@/utils/walletOwnership'

// Render further beyond the viewport so fast scrolls hit fewer blank cells.
const TX_LIST_DRAW_DISTANCE = 500

// FlashList 2 keeps the first visible row anchored by default, so sorting the
// rows or adding group headers above it would scroll the new top out of view.
const LIST_VISIBLE_CONTENT_POSITION = { disabled: true }

const ACTIVE_PAYJOIN_STATUSES = new Set([
  'ready',
  'waiting',
  'negotiating',
  'initializing',
  'proposal_received',
  'finalizing',
  // Keep receive cards after proposal POST until the payjoin tx is in the
  // wallet (mempool/confirmed) or the user discards the session.
  'completed'
])

function payjoinSessionAmountSats(session: PayjoinSession): number {
  if (session.amountSats !== undefined && session.amountSats > 0) {
    return session.amountSats
  }
  const parsed = parsePayjoinUri(session.uri)
  if (parsed.params?.amountBtc !== undefined && parsed.params.amountBtc > 0) {
    return Math.round(parsed.params.amountBtc * SATS_PER_BITCOIN)
  }
  return 0
}

function payjoinSessionStatusLabel(session: PayjoinSession): string {
  if (session.role === 'sender') {
    if (session.status === 'negotiating') {
      return t('transaction.build.payjoin.stage.checkingProposal')
    }
    return t('transaction.build.payjoin.waitingReceiver')
  }
  if (
    session.status === 'proposal_received' ||
    session.status === 'finalizing'
  ) {
    return t('receive.payjoin.status.contributing')
  }
  if (session.status === 'negotiating') {
    return t('receive.payjoin.status.polling')
  }
  if (isPayjoinSuccess(session.status)) {
    return t('receive.payjoin.status.completed')
  }
  return t('receive.payjoin.status.waiting')
}

function PayjoinSessionCard({
  accountId,
  session
}: {
  accountId: string
  session: PayjoinSession
}) {
  const router = useRouter()
  const removeSession = usePayjoinSessionsStore((state) => state.removeSession)
  const [setAccountId, setPayjoinUri, setPsbt] = useTransactionBuilderStore(
    useShallow((state) => [
      state.setAccountId,
      state.setPayjoinUri,
      state.setPsbt
    ])
  )
  const [btcPrice, fiatCurrency] = usePriceStore(
    useShallow((state) => [state.btcPrice, state.fiatCurrency])
  )
  const privacyMode = useSettingsStore((state) => state.privacyMode)
  const { showCurrentFiat } = useFiatData()
  const nowMs = useNow()

  const amountSats = payjoinSessionAmountSats(session)
  const pollUrl = session.pjEndpoint
    ? session.pjEndpoint.split('#')[0]
    : undefined
  const currentFiatPrice =
    showCurrentFiat && btcPrice && btcPrice > 0 && amountSats > 0
      ? formatFiatPrice(amountSats, btcPrice)
      : ''
  const isSender = session.role === 'sender'
  const expiringLabel = formatPayjoinExpiringLabel(session.expiresAt, nowMs)

  function handleOpenSession() {
    if (!isSender) {
      router.navigate(`/signer/bitcoin/account/${accountId}/receive`)
      return
    }
    setAccountId(accountId)
    if (session.uri) {
      setPayjoinUri(session.uri)
    }
    if (session.originalPsbtBase64) {
      setPsbt(new Psbt(session.originalPsbtBase64))
      router.navigate(
        `/signer/bitcoin/account/${accountId}/signAndSend/signTransaction`
      )
      return
    }
    router.navigate(
      `/signer/bitcoin/account/${accountId}/signAndSend/ioPreview`
    )
  }

  function handleDiscardSession() {
    removeSession(session.id)
  }

  return (
    <SSPressable onPress={handleOpenSession} activeOpacity={0.7}>
      <SSVStack
        gap="none"
        style={{
          opacity: 0.85,
          paddingBottom: 8,
          paddingHorizontal: 0,
          paddingTop: 2
        }}
      >
        <SSHStack justifyBetween style={{ alignItems: 'center' }}>
          <SSHStack gap="xs" style={{ alignItems: 'center', flexShrink: 1 }}>
            <SSText color="muted" size="xs">
              {isSender
                ? t('transaction.payjoin.send')
                : t('transaction.payjoin.receive')}
            </SSText>
            {expiringLabel ? (
              <SSText testID="payjoin-session-expiring" size="xs" color="muted">
                · {expiringLabel}
              </SSText>
            ) : null}
          </SSHStack>
          <SSText size="xs" style={{ color: Colors.warning }}>
            {payjoinSessionStatusLabel(session)}
          </SSText>
        </SSHStack>
        <SSVStack gap="none" style={{ marginTop: 2 }}>
          <SSHStack gap="sm" style={{ alignItems: 'center' }}>
            <SSTransactionTypeIcon
              type={isSender ? 'send' : 'receive'}
              textSize="4xl"
            />
            <SSText
              size="4xl"
              weight="light"
              style={{
                color: Colors.gray[400],
                letterSpacing: Typography.amountLetterSpacing.header,
                lineHeight: Sizes.text.fontSize['4xl']
              }}
            >
              {privacyMode
                ? '••••'
                : amountSats > 0
                  ? amountSats.toLocaleString()
                  : '--'}
            </SSText>
            <SSText color="muted" size="sm">
              {t('bitcoin.sats')}
            </SSText>
          </SSHStack>
          {currentFiatPrice !== '' ? (
            <SSHStack gap="xs" style={{ height: 18, marginTop: 0 }}>
              <SSText style={{ color: Colors.gray[400] }} size="sm">
                {privacyMode ? '••••' : currentFiatPrice}
              </SSText>
              <SSText style={{ color: Colors.gray[500] }} size="sm">
                {fiatCurrency}
              </SSText>
            </SSHStack>
          ) : null}
        </SSVStack>
        <SSHStack justifyBetween style={{ marginTop: 2 }}>
          <SSText
            size="xs"
            color="muted"
            style={{ flex: 1, paddingRight: 8 }}
            numberOfLines={1}
          >
            {pollUrl ?? session.address}
          </SSText>
          <SSPressable
            onPress={(e) => {
              e.stopPropagation()
              handleDiscardSession()
            }}
            hitSlop={{ bottom: 8, left: 8, right: 8, top: 8 }}
          >
            <SSText size="xs" style={{ color: Colors.gray[500] }}>
              {t('transaction.discard')}
            </SSText>
          </SSPressable>
        </SSHStack>
      </SSVStack>
    </SSPressable>
  )
}

const DRAFT_RESUME_SCREEN: Record<DraftResumeStep, string> = {
  io: 'ioPreview',
  preview: 'previewTransaction',
  sign: 'signTransaction'
}

function DraftTransactionCard({ accountId }: { accountId: string }) {
  const router = useRouter()
  const [drafts, discardDraft] = useTransactionBuilderStore(
    useShallow((state) => [state.drafts, state.discardDraft])
  )
  const [btcPrice, fiatCurrency] = usePriceStore(
    useShallow((state) => [state.btcPrice, state.fiatCurrency])
  )
  const privacyMode = useSettingsStore((state) => state.privacyMode)
  const { showCurrentFiat } = useFiatData()

  const draft = drafts[accountId]
  const readyToBroadcast = !!draft?.signedTx
  const { inputCount, outputCount } = getDraftIoCounts(draft)
  const fee = draft?.fee ?? 0
  const { label } = parseLabel(getDraftLabel(draft))
  const totalOut = getDraftPaymentAmount(draft)
  const inputLabel =
    inputCount === 1
      ? t('transaction.input.singular')
      : t('transaction.input.plural')
  const outputLabel =
    outputCount === 1
      ? t('transaction.output.singular')
      : t('transaction.output.plural')
  const currentFiatPrice =
    showCurrentFiat && btcPrice && btcPrice > 0 && totalOut > 0
      ? formatFiatPrice(totalOut, btcPrice)
      : ''

  return (
    <SSPressable
      onPress={() =>
        router.navigate(
          `/signer/bitcoin/account/${accountId}/signAndSend/${DRAFT_RESUME_SCREEN[getDraftResumeStep(draft)]}`
        )
      }
      activeOpacity={0.7}
    >
      <SSVStack
        gap="none"
        style={{
          opacity: 0.85,
          paddingBottom: 8,
          paddingHorizontal: 0,
          paddingTop: 2
        }}
      >
        <SSHStack justifyBetween>
          <SSText color="muted" size="xs">
            {t('transaction.draft')}
          </SSText>
          <SSText size="xs" style={{ color: Colors.warning }}>
            {readyToBroadcast
              ? t('transaction.readyToBroadcast')
              : t('transaction.unsent')}
          </SSText>
        </SSHStack>
        <SSVStack gap="none" style={{ marginTop: 2 }}>
          <SSHStack gap="sm" style={{ alignItems: 'center' }}>
            <SSTransactionTypeIcon type="send" textSize="4xl" />
            <SSText
              size="4xl"
              weight="light"
              style={{
                color: Colors.gray[400],
                letterSpacing: Typography.amountLetterSpacing.header,
                lineHeight: Sizes.text.fontSize['4xl']
              }}
            >
              {privacyMode
                ? '••••'
                : totalOut > 0
                  ? totalOut.toLocaleString()
                  : '--'}
            </SSText>
            <SSText color="muted" size="sm">
              {t('bitcoin.sats')}
            </SSText>
          </SSHStack>
          {currentFiatPrice !== '' ? (
            <SSHStack gap="xs" style={{ height: 18, marginTop: 0 }}>
              <SSText style={{ color: Colors.gray[400] }} size="sm">
                {privacyMode ? '••••' : currentFiatPrice}
              </SSText>
              <SSText style={{ color: Colors.gray[500] }} size="sm">
                {fiatCurrency}
              </SSText>
            </SSHStack>
          ) : null}
        </SSVStack>
        <SSText
          size="xs"
          numberOfLines={1}
          style={[{ marginTop: 4 }, !label && { color: Colors.gray[500] }]}
        >
          {label || t('transaction.noLabel').toUpperCase()}
        </SSText>
        <SSHStack justifyBetween style={{ marginTop: 2 }}>
          <SSText size="xs" color="muted">
            {inputCount} {inputLabel}
            {outputCount > 0 ? `, ${outputCount} ${outputLabel}` : ''}
            {fee > 0 ? `, ${fee.toLocaleString()} ${t('bitcoin.sats')}` : ''}
          </SSText>
          <SSPressable
            onPress={(e) => {
              e.stopPropagation()
              discardDraft(accountId)
            }}
            hitSlop={{ bottom: 8, left: 8, right: 8, top: 8 }}
          >
            <SSText size="xs" style={{ color: Colors.gray[500] }}>
              {t('transaction.discard')}
            </SSText>
          </SSPressable>
        </SSHStack>
      </SSVStack>
    </SSPressable>
  )
}

type TotalTransactionsProps = {
  account: Account
  handleOnRefresh: () => Promise<void>
  handleOnCheckAll: () => Promise<void>
  handleOnForceRescan: () => Promise<void>
  handleOnExpand: (state: boolean) => void
  expand: boolean
  refreshing: boolean
  blockchainHeight: number
  syncStatus?: Account['syncStatus']
  tasksDone?: number
  totalTasks?: number
  transactionsFound?: number
  currentBlockTimeSec?: number
  scanFromTimeSec?: number
}

type ActivityToolbarLabelsParams = {
  lastSyncedAt: Account['lastSyncedAt']
  nowMs: number
  syncProgress: Account['syncProgress']
  syncStatus?: Account['syncStatus']
}

function activityToolbarLabels({
  lastSyncedAt,
  nowMs,
  syncProgress,
  syncStatus
}: ActivityToolbarLabelsParams): string[] {
  if (syncStatus === 'syncing') {
    return syncTickerLabels(syncProgress ?? {})
  }
  if (syncStatus === 'queued') {
    return [t('account.sync.status.queued')]
  }
  if (syncStatus === 'timeout') {
    return [t('account.sync.status.timeout')]
  }
  return [lastSyncedLabel(lastSyncedAt, nowMs)]
}

function AccountActivityToolbar({
  isSyncing,
  labels,
  lastFullCheckAt,
  lastSyncedAt,
  nowMs,
  onCheckAll,
  onDeepRescan,
  leftActions,
  rightActions
}: {
  isSyncing: boolean
  labels: string[]
  lastFullCheckAt: Account['lastFullCheckAt']
  lastSyncedAt: Account['lastSyncedAt']
  nowMs: number
  onCheckAll: () => Promise<void>
  onDeepRescan: () => Promise<void>
  leftActions: ReactNode
  rightActions: ReactNode
}) {
  const [detailsVisible, setDetailsVisible] = useState(false)

  function handleCheckAll() {
    setDetailsVisible(false)
    void onCheckAll()
  }

  function handleDeepRescan() {
    setDetailsVisible(false)
    void onDeepRescan()
  }

  return (
    <SSHStack justifyBetween style={styles.activityToolbar}>
      {leftActions}
      <SSPressable
        accessibilityLabel={labels.join(', ')}
        accessibilityRole="button"
        onPress={() => setDetailsVisible(true)}
        style={styles.activityToolbarCenter}
      >
        <SSHStack gap="xs">
          {isSyncing ? <SSLoader size={14} /> : null}
          <SSSyncTicker labels={labels} />
        </SSHStack>
      </SSPressable>
      {rightActions}
      <SSSyncDetailsModal
        visible={detailsVisible}
        isSyncing={isSyncing}
        lastSyncedLabel={lastSyncedLabel(lastSyncedAt, nowMs)}
        lastFullCheckLabel={lastFullCheckLabel(lastFullCheckAt, nowMs)}
        onCheckAll={handleCheckAll}
        onDeepRescan={handleDeepRescan}
        onClose={() => setDetailsVisible(false)}
      />
    </SSHStack>
  )
}

function SyncScanStats({
  syncStatus,
  tasksDone,
  totalTasks,
  transactionsFound,
  currentBlockTimeSec,
  scanFromTimeSec
}: {
  syncStatus?: Account['syncStatus']
  tasksDone?: number
  totalTasks?: number
  transactionsFound?: number
  currentBlockTimeSec?: number
  scanFromTimeSec?: number
}) {
  const trackerRef = useRef(createScanThroughputTracker())
  const [throughput, setThroughput] = useState<ScanThroughput>({
    blocksPerSec: null,
    etaSeconds: null,
    pct: 0
  })

  const isSyncing = syncStatus === 'syncing'
  const hasBlockProgress =
    tasksDone !== undefined && totalTasks !== undefined && totalTasks > 0
  // Full-history / first scan emits birthday→tip date metadata. Incremental
  // catch-ups only get the blocks/% line.
  const isInitialScan =
    currentBlockTimeSec !== undefined && scanFromTimeSec !== undefined

  useEffect(() => {
    setThroughput(
      trackerRef.current.update(
        hasBlockProgress ? tasksDone : undefined,
        hasBlockProgress ? totalTasks : undefined,
        isSyncing && isInitialScan
      )
    )
  }, [hasBlockProgress, isInitialScan, isSyncing, tasksDone, totalTasks])

  // Primary sync / last-synced copy lives in the toolbar title. This block only
  // adds initial-scan extras so the list does not jump for normal catch-ups.
  if (!isSyncing || !isInitialScan) {
    return null
  }

  const rateLabel =
    throughput.blocksPerSec !== null
      ? t('account.syncBlocksPerSec', {
          rate: formatBlocksPerSec(throughput.blocksPerSec)
        })
      : null
  const etaLabel =
    throughput.etaSeconds !== null
      ? t('account.syncEta', {
          eta: formatScanDuration(throughput.etaSeconds)
        })
      : hasBlockProgress
        ? t('account.syncEtaCalculating')
        : null

  const scanRangeLabel = t('account.syncScanRange', {
    current: formatDate(currentBlockTimeSec * MS_PER_SECOND),
    from: formatDate(scanFromTimeSec * MS_PER_SECOND)
  })

  const txFoundLabel =
    transactionsFound !== undefined
      ? t('account.syncTransactionsFound', {
          count: transactionsFound
        })
      : null

  return (
    <SSVStack gap="xs" style={styles.syncStats}>
      <SSText center size="xs" color="muted">
        {scanRangeLabel}
      </SSText>
      {rateLabel || etaLabel || txFoundLabel ? (
        <SSHStack gap="sm" style={{ justifyContent: 'center' }}>
          {txFoundLabel ? (
            <SSText center size="xs" color="muted">
              {txFoundLabel}
            </SSText>
          ) : null}
          {txFoundLabel && (rateLabel || etaLabel) ? (
            <SSText center size="xs" color="muted">
              ·
            </SSText>
          ) : null}
          {rateLabel ? (
            <SSText center size="xs" color="muted">
              {rateLabel}
            </SSText>
          ) : null}
          {rateLabel && etaLabel ? (
            <SSText center size="xs" color="muted">
              ·
            </SSText>
          ) : null}
          {etaLabel ? (
            <SSText center size="xs" color="muted">
              {etaLabel}
            </SSText>
          ) : null}
        </SSHStack>
      ) : null}
      {hasBlockProgress ? (
        <View style={styles.syncProgressTrack}>
          <View
            style={[styles.syncProgressFill, { width: `${throughput.pct}%` }]}
          />
        </View>
      ) : null}
    </SSVStack>
  )
}

function TotalTransactions({
  account,
  handleOnRefresh,
  handleOnCheckAll,
  handleOnForceRescan,
  handleOnExpand,
  expand,
  refreshing,
  blockchainHeight,
  syncStatus,
  tasksDone,
  totalTasks,
  transactionsFound,
  currentBlockTimeSec,
  scanFromTimeSec
}: TotalTransactionsProps) {
  const display = useDisplayPreferences()
  const historyChartDisplay = useHistoryChartDisplay()
  const automaticTagsByTxid = getAutomaticTagsByTxid(account)
  const { width } = useWindowDimensions()
  const horizontalPaddingPx = width * 0.06
  const [sortField, setSortField] = useState<TransactionSortField>('date')
  const [sortDirection, setSortDirection] = useState<Direction>('desc')

  const drafts = useTransactionBuilderStore((state) => state.drafts)
  const payjoinSessions = usePayjoinSessionsStore((state) => state.sessions)

  const savedDraft = drafts[account.id]
  const hasDraft =
    savedDraft !== undefined &&
    (Object.keys(savedDraft.inputs).length > 0 || savedDraft.outputs.length > 0)
  const nowMs = useNow()
  const activePayjoinSessions = useMemo(
    () =>
      payjoinSessions.filter(
        (session) =>
          session.accountId === account.id &&
          session.expiresAt > nowMs &&
          ACTIVE_PAYJOIN_STATUSES.has(session.status) &&
          // Sender completed strips nativeState — hide those. Receiver completed
          // stays visible until mempool sync or discard.
          (session.role === 'receiver' || !!session.nativeState)
      ),
    [account.id, nowMs, payjoinSessions]
  )

  // Drop completed receive cards once the payjoin tx shows up in the wallet
  // (typically after the sender broadcasts and we sync / see mempool).
  useEffect(() => {
    const knownTxIds = new Set(account.transactions.map((tx) => tx.id))
    const { removeSession } = usePayjoinSessionsStore.getState()
    for (const session of activePayjoinSessions) {
      if (
        session.role === 'receiver' &&
        session.status === 'completed' &&
        session.txid &&
        knownTxIds.has(session.txid)
      ) {
        removeSession(session.id)
      }
    }
  }, [account.transactions, activePayjoinSessions])
  // Sender waiting already owns the in-progress send (PSBT + mailbox). Showing
  // the transaction-builder draft beside it duplicates the same payment.
  const hasActiveSenderPayjoin = activePayjoinSessions.some(
    (session) => session.role === 'sender'
  )
  const showDraft = hasDraft && !hasActiveSenderPayjoin
  const hasActivityHeader = showDraft || activePayjoinSessions.length > 0
  const router = useRouter()

  const annotatedTransactions = useMemo(
    () =>
      annotateTransactionsWithWalletOwnership(
        [...account.transactions],
        account.addresses,
        account.utxos
      ),
    [account.addresses, account.transactions, account.utxos]
  )

  const sortedTransactions = useMemo(
    () => sortTransactions(annotatedTransactions, sortDirection, sortField),
    [annotatedTransactions, sortDirection, sortField]
  )

  const chartTransactions = useMemo(
    () => sortTransactions(annotatedTransactions, 'asc', 'date'),
    [annotatedTransactions]
  )

  function handleTransactionSortChanged(
    field: TransactionSortField,
    direction: Direction
  ) {
    setSortField(field)
    setSortDirection(direction)
  }

  const balanceByTxId = useMemo(
    () => getTransactionRunningBalances(annotatedTransactions),
    [annotatedTransactions]
  )

  const maxBalance = useMemo(() => {
    if (balanceByTxId.size === 0) {
      return 0
    }
    return Math.max(...balanceByTxId.values())
  }, [balanceByTxId])

  const [showHistoryChart, setShowHistoryChart] = useState<boolean>(false)
  const isSyncing = syncStatus === 'syncing'
  const activityLabels = activityToolbarLabels({
    lastSyncedAt: account.lastSyncedAt,
    nowMs,
    syncProgress: account.syncProgress,
    syncStatus
  })
  const emptyListLabel = isTransactionHistoryLoading({ refreshing, syncStatus })
    ? t('account.transactions.loading')
    : t('account.transactions.empty')

  return (
    <View style={{ flex: 1, paddingHorizontal: '6%' }}>
      <AccountActivityToolbar
        isSyncing={isSyncing}
        labels={activityLabels}
        lastFullCheckAt={account.lastFullCheckAt}
        lastSyncedAt={account.lastSyncedAt}
        nowMs={nowMs}
        onCheckAll={handleOnCheckAll}
        onDeepRescan={handleOnForceRescan}
        leftActions={
          <SSHStack>
            <SSIconButton
              onPress={() => handleOnRefresh()}
              onLongPress={() => handleOnForceRescan()}
            >
              <SSIconRefresh height={16} width={19} />
            </SSIconButton>
            <SSIconButton onPress={() => handleOnExpand(!expand)}>
              {expand ? (
                <SSIconCollapse height={15} width={15} />
              ) : (
                <SSIconExpand height={15} width={16} />
              )}
            </SSIconButton>
            {showHistoryChart && (
              <SSIconButton
                onPress={() => router.navigate(`/settings/features/charts`)}
              >
                <SSIconChartSettings width={22} height={18} />
              </SSIconButton>
            )}
          </SSHStack>
        }
        rightActions={
          <SSHStack>
            <SSIconButton
              onPress={() =>
                router.navigate(`/signer/bitcoin/account/${account.id}/search`)
              }
            >
              <SSIconSearch height={18} width={18} />
            </SSIconButton>
            <SSIconButton onPress={() => setShowHistoryChart((prev) => !prev)}>
              {showHistoryChart ? (
                <SSIconMenu width={18} height={18} />
              ) : (
                <SSIconHistoryChart width={18} height={18} />
              )}
            </SSIconButton>
          </SSHStack>
        }
      />
      <SyncScanStats
        syncStatus={syncStatus}
        tasksDone={tasksDone}
        totalTasks={totalTasks}
        transactionsFound={transactionsFound}
        currentBlockTimeSec={currentBlockTimeSec}
        scanFromTimeSec={scanFromTimeSec}
      />
      {showHistoryChart ? null : (
        <SSHStack
          gap="sm"
          style={{
            alignItems: 'center',
            borderBottomColor: Colors.gray[900],
            borderBottomWidth: 1,
            justifyContent: 'flex-end',
            paddingBottom: 8
          }}
        >
          {UTXO_SORT_FIELDS.map((field) => (
            <SSSortDirectionToggle
              key={field}
              label={utxoSortFieldLabel(field)}
              active={sortField === field}
              direction={sortField === field ? sortDirection : undefined}
              onDirectionChanged={(direction) =>
                handleTransactionSortChanged(field, direction)
              }
            />
          ))}
        </SSHStack>
      )}
      {showHistoryChart && sortedTransactions.length > 0 ? (
        <View
          style={{
            flex: 1,
            marginHorizontal: -horizontalPaddingPx
          }}
        >
          <SSHistoryChart
            {...historyChartDisplay}
            transactions={chartTransactions}
            utxos={account.utxos}
            blockchainHeight={blockchainHeight}
            onOpenUtxo={(txid, vout) =>
              router.navigate(
                `/signer/bitcoin/account/${account.id}/transaction/${txid}/utxo/${vout}`
              )
            }
            onOpenTransaction={(txid) =>
              router.navigate(
                `/signer/bitcoin/account/${account.id}/transaction/${txid}`
              )
            }
          />
        </View>
      ) : (
        <SSVStack
          style={{
            flex: 1,
            minHeight: 200
          }}
          gap={expand ? 'sm' : 'md'}
        >
          <View style={styles.listWithLoader}>
            <FlashList
              data={sortedTransactions}
              maintainVisibleContentPosition={LIST_VISIBLE_CONTENT_POSITION}
              ListHeaderComponent={
                hasActivityHeader ? (
                  <SSVStack gap="sm">
                    {showDraft ? (
                      <DraftTransactionCard accountId={account.id} />
                    ) : null}
                    {activePayjoinSessions.map((session) => (
                      <PayjoinSessionCard
                        key={session.id}
                        accountId={account.id}
                        session={session}
                      />
                    ))}
                  </SSVStack>
                ) : null
              }
              renderItem={({ item }) => (
                <SSVStack gap="none">
                  <SSBalanceChangeBar
                    transaction={item}
                    balance={balanceByTxId.get(item.id)}
                    maxBalance={maxBalance}
                  />
                  <SSTransactionCard
                    {...display}
                    transaction={item}
                    automaticTags={automaticTagsByTxid.get(item.id)}
                    expand={expand}
                    walletBalance={balanceByTxId.get(item.id)}
                    blockHeight={blockchainHeight}
                    onPress={() =>
                      router.navigate(
                        `/signer/bitcoin/account/${account.id}/transaction/${item.id}`
                      )
                    }
                    onOpenFiatSettings={() =>
                      router.navigate('/settings/features/fiatData')
                    }
                  />
                </SSVStack>
              )}
              ListEmptyComponent={
                <SSVStack style={{ alignItems: 'center', paddingTop: 50 }}>
                  <SSText color="muted">{emptyListLabel}</SSText>
                </SSVStack>
              }
              drawDistance={TX_LIST_DRAW_DISTANCE}
              keyExtractor={(item) => item.id}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={handleOnRefresh}
                  tintColor={Colors.transparent}
                  colors={[Colors.transparent]}
                  progressBackgroundColor={Colors.transparent}
                  progressViewOffset={9999}
                />
              }
            />
            {refreshing && syncStatus !== 'syncing' ? (
              <View style={styles.loaderOverlay} pointerEvents="none">
                <SSLoader size={32} />
              </View>
            ) : null}
          </View>
        </SSVStack>
      )}
    </View>
  )
}

type DerivedAddressesProps = {
  account: Account
  setSortDirection: Dispatch<React.SetStateAction<Direction>>
  sortDirection: Direction
  handleOnExpand: (state: boolean) => void
  expand: boolean
  setChange: Dispatch<React.SetStateAction<boolean>>
  change: boolean
  perPage?: number
}

function SSAddressTable({
  addresses,
  renderItem,
  isMultiAddressWatchOnly,
  isLoadingAddresses,
  onLoadMore
}: {
  addresses: Address[]
  renderItem: ({ item }: { item: Address }) => React.ReactElement
  isMultiAddressWatchOnly: boolean
  isLoadingAddresses: boolean
  onLoadMore: () => void
}) {
  const { width: SCREEN_WIDTH } = useWindowDimensions()
  const ADDRESS_TABLE_WIDTH = SCREEN_WIDTH * 1.2
  return (
    <ScrollView style={{ marginTop: 10 }} horizontal>
      <SSVStack gap="none" style={{ width: ADDRESS_TABLE_WIDTH }}>
        <SSHStack
          style={[addressTableStyles.headerRow, { width: ADDRESS_TABLE_WIDTH }]}
        >
          <SSText
            style={[
              addressTableStyles.headerText,
              addressTableStyles.columnIndex
            ]}
          >
            #
          </SSText>
          <SSText
            style={[
              addressTableStyles.headerText,
              addressTableStyles.columnAddress
            ]}
          >
            {t('bitcoin.address')}
          </SSText>
          <SSText
            style={[
              addressTableStyles.headerText,
              addressTableStyles.columnLabel
            ]}
          >
            {t('common.label')}
          </SSText>
          <SSText
            style={[
              addressTableStyles.headerText,
              addressTableStyles.columnSats
            ]}
          >
            {t('address.list.table.balance')}
          </SSText>
          <SSText
            style={[
              addressTableStyles.headerText,
              addressTableStyles.columnTxs
            ]}
          >
            {t('address.list.table.tx')}
          </SSText>
          <SSText
            style={[
              addressTableStyles.headerText,
              addressTableStyles.columnUtxos
            ]}
          >
            {t('address.list.table.utxo')}
          </SSText>
        </SSHStack>
        <ScrollView
          nestedScrollEnabled
          contentContainerStyle={{ paddingBottom: 24 }}
        >
          <SSVStack gap="none">
            {addresses.map((address) => (
              <View
                key={`${address.index || ''}:${address.address}:${address.keychain || ''}`}
              >
                {renderItem({ item: address })}
              </View>
            ))}
            {!isMultiAddressWatchOnly ? (
              <SSButton
                variant="outline"
                uppercase
                style={{
                  marginTop: 10,
                  width: SCREEN_WIDTH * 0.88
                }}
                label={t('common.loadMore')}
                disabled={isLoadingAddresses}
                onPress={onLoadMore}
              />
            ) : null}
          </SSVStack>
        </ScrollView>
      </SSVStack>
    </ScrollView>
  )
}

function SSAddressList({
  addresses,
  accountId,
  exposureByAddress,
  isMultiAddressWatchOnly,
  isLoadingAddresses,
  onLoadMore,
  privacyMode
}: {
  addresses: Address[]
  accountId: string
  exposureByAddress: Map<string, AddressExposureAnalysis>
  isMultiAddressWatchOnly: boolean
  isLoadingAddresses: boolean
  onLoadMore: () => void
  privacyMode: boolean
}) {
  return (
    <ScrollView>
      <SSVStack style={{ paddingVertical: 10 }}>
        {addresses.map((address, index) => (
          <SSVStack key={address.address} gap="xs">
            {index > 0 && <SSSeparator color="gradient" />}
            <SSPressable
              onPress={() =>
                router.navigate({
                  params: { addr: address.address, id: accountId },
                  pathname: '/signer/bitcoin/account/[id]/address/[addr]'
                })
              }
            >
              <AddressCard
                address={{ index, ...address }}
                exposureRisk={exposureByAddress.get(address.address)?.risk}
                privacyMode={privacyMode}
              />
            </SSPressable>
          </SSVStack>
        ))}
        {!isMultiAddressWatchOnly && (
          <SSButton
            variant="outline"
            uppercase
            style={{ alignSelf: 'stretch', marginTop: 10 }}
            label={t('common.loadMore')}
            disabled={isLoadingAddresses}
            onPress={onLoadMore}
          />
        )}
      </SSVStack>
    </ScrollView>
  )
}

type DerivedAddressSyncParams = {
  account: Account
  addressCount: number
  network: ReturnType<typeof appNetworkToBdkNetwork>
  perPage: number
  setAddressCount: (count: number) => void
  updateAccount: (account: Account) => void
  wallet: NonNullable<ReturnType<typeof useGetAccountWallet>>
}

async function syncDerivedAddressPage({
  account,
  addressCount,
  network,
  perPage,
  setAddressCount,
  updateAccount,
  wallet
}: DerivedAddressSyncParams) {
  const result = await getLastUnusedAddressFromWallet(wallet)
  if (!result) {
    return
  }
  const minItems = Math.ceil((result.index + 1) / perPage) * perPage

  // When `addressCount` defaults to `perPage` but `account.addresses` is still
  // empty, `minItems <= addressCount` is true and we must not bail out or the
  // Used Addresses tab never loads its first page.
  const shouldSkip = minItems <= addressCount && account.addresses.length > 0

  if (shouldSkip) {
    return
  }

  const nextCount = Math.max(minItems, addressCount)
  setAddressCount(nextCount)
  updateAccount(
    withWalletAddresses(account, getWalletAddresses(wallet, network, nextCount))
  )
}

/**
 * How much a refresh checks: `auto` lets the sync use a quick check, `all`
 * checks every address, `deep` also looks past the last used address.
 */
type RefreshDepth = 'auto' | 'all' | 'deep'

type AccountWallet = NonNullable<ReturnType<typeof useGetAccountWallet>>

type RunRefreshAccountSyncParams = {
  account: Account
  checkAllAccountAddresses: (
    account: Account,
    wallet: AccountWallet
  ) => Promise<Account | null>
  depth: RefreshDepth
  isImportAddress: boolean
  syncAccountWithAddress: (account: Account) => Promise<Account>
  syncAccountWithWallet: (
    account: Account,
    wallet: AccountWallet,
    forceFullScan?: boolean,
    isPriority?: boolean
  ) => Promise<Account | null>
  wallet: AccountWallet | undefined
}

function runRefreshAccountSync({
  account,
  checkAllAccountAddresses,
  depth,
  isImportAddress,
  syncAccountWithAddress,
  syncAccountWithWallet,
  wallet
}: RunRefreshAccountSyncParams): Promise<Account | null> {
  if (isImportAddress) {
    return syncAccountWithAddress(account)
  }
  if (!wallet) {
    throw new Error(t('error.notFound.wallet'))
  }
  if (depth === 'all') {
    return checkAllAccountAddresses(account, wallet)
  }
  return syncAccountWithWallet(account, wallet, depth === 'deep', true)
}

function DerivedAddresses({
  account,
  handleOnExpand,
  setChange,
  change,
  expand,
  setSortDirection,
  sortDirection,
  perPage = 10
}: DerivedAddressesProps) {
  const wallet = useGetAccountWallet(account.id)
  const network = appNetworkToBdkNetwork(
    useBlockchainStore((state) => state.selectedNetwork)
  )
  const updateAccount = useAccountsStore((state) => state.updateAccount)
  const [privacyMode, flagTaprootExposure] = useSettingsStore(
    useShallow((state) => [state.privacyMode, state.flagTaprootExposure])
  )

  const [addressPath, setAddressPath] = useState('')
  // How many addresses to read from the wallet for each of receive and change.
  const [addressCount, setAddressCount] = useState(
    Math.max(perPage, getReceiveAddressCount(account))
  )
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(false)
  const [addressView, setAddressView] = useState<'table' | 'list'>('table')
  const [exposureFilter, setExposureFilter] =
    useState<AddressExposureFilter>('all')

  const exposureSummary = analyzeAccountExposure(account, {
    taprootExposed: flagTaprootExposure
  })
  const activeExposureFilter = getActiveAddressExposureFilter(
    exposureSummary,
    exposureFilter
  )

  const isUpdatingAddresses = useRef(false)
  const isMultiAddressWatchOnly = useMemo(
    () =>
      account.keys.length > 1 &&
      account.keys[0].creationType === 'importAddress',
    [account]
  )
  const visibleAddresses = sortAddressesByIndex(
    account.addresses.filter(
      (address) =>
        (isMultiAddressWatchOnly ||
          (change
            ? address.keychain === 'internal'
            : address.keychain === 'external')) &&
        matchesAddressExposureFilter(
          exposureSummary.byAddress.get(address.address),
          activeExposureFilter
        )
    ),
    sortDirection
  )

  function updateDerivationPath() {
    if (isMultiAddressWatchOnly) {
      return
    }
    if (account.keys[0].derivationPath) {
      setAddressPath(`${account.keys[0].derivationPath}/${change ? 1 : 0}`)
    }
  }

  function loadExactAccountAddresses() {
    setAddressCount(account.addresses.length)
  }

  function trimLabel(label: string | undefined): string {
    if (!label) {
      return t('transaction.noLabel')
    }
    return label.length > 14 ? `${label.slice(0, 14)}...` : label
  }

  function refreshAddresses() {
    if (isMultiAddressWatchOnly) {
      loadExactAccountAddresses()
      return
    }

    if (!wallet) {
      toast.error(t('error.notFound.wallet'))
      return
    }
    updateAccount(
      withWalletAddresses(
        account,
        getWalletAddresses(wallet, network, addressCount)
      )
    )
  }

  async function loadMoreAddresses() {
    if (isMultiAddressWatchOnly) {
      loadExactAccountAddresses()
      return
    }

    if (!wallet) {
      toast.error(t('error.notFound.wallet'))
      return
    }
    const newAddressCount =
      getReceiveAddressCount(account) < addressCount
        ? addressCount
        : addressCount + perPage
    setAddressCount(newAddressCount)
    setIsLoadingAddresses(true)

    const walletAddresses = await getWalletAddresses(
      wallet,
      network,
      newAddressCount
    )
    setIsLoadingAddresses(false)
    updateAccount(withWalletAddresses(account, walletAddresses))
  }

  async function updateAddresses() {
    if (!wallet || isLoadingAddresses || isUpdatingAddresses.current) {
      return
    }

    isUpdatingAddresses.current = true

    try {
      await syncDerivedAddressPage({
        account,
        addressCount,
        network,
        perPage,
        setAddressCount,
        updateAccount,
        wallet
      })
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown'
      toast.error(`${'Failed to update addresses'}: ${reason}`)
    }
    isUpdatingAddresses.current = false
  }

  useEffect(() => {
    updateDerivationPath()
  }, [change]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    updateAddresses()
  }, [account.id, account.keys[0]?.derivationPath]) // eslint-disable-line react-hooks/exhaustive-deps

  const renderItem = ({ item }: { item: Address }) => {
    const exposureRisk = exposureSummary.byAddress.get(item.address)?.risk
    const totalBalance = getAccountTotalBalance(item.summary)
    return (
      <SSPressable
        onPress={() =>
          router.navigate(
            `/signer/bitcoin/account/${account.id}/address/${item.address}`
          )
        }
      >
        <SSHStack style={addressTableStyles.row}>
          <SSText
            style={[
              addressTableStyles.indexText,
              addressTableStyles.columnIndex
            ]}
          >
            {item.index}
          </SSText>
          <SSVStack gap="xs" style={addressTableStyles.columnAddress}>
            <SSText type="mono" style={addressTableStyles.addressText}>
              {formatAddress(item.address, 'default')}
            </SSText>
            {exposureRisk ? (
              <SSExposureBadge risk={exposureRisk} compact />
            ) : null}
          </SSVStack>
          <SSText
            style={[
              addressTableStyles.columnLabel,
              { color: item.label ? '#fff' : '#333' }
            ]}
          >
            {trimLabel(item.label)}
          </SSText>
          <SSText
            style={[
              addressTableStyles.columnSats,
              { color: totalBalance === 0 ? '#333' : '#fff' }
            ]}
          >
            {privacyMode ? (
              PRIVACY_MASK
            ) : (
              <SSStyledSatText amount={totalBalance} textSize="xs" />
            )}
          </SSText>
          <SSText
            style={[
              addressTableStyles.columnTxs,
              { color: item.summary.transactions === 0 ? '#333' : '#fff' }
            ]}
          >
            {item.summary.transactions}
          </SSText>
          <SSText
            style={[
              addressTableStyles.columnUtxos,
              { color: item.summary.utxos === 0 ? '#333' : '#fff' }
            ]}
          >
            {item.summary.utxos}
          </SSText>
        </SSHStack>
      </SSPressable>
    )
  }

  return (
    <View style={addressTableStyles.container}>
      <SSHStack justifyBetween style={addressListStyles.header}>
        <SSHStack>
          <SSIconButton onPress={refreshAddresses}>
            <SSIconRefresh height={16} width={19} />
          </SSIconButton>
          <SSIconButton onPress={() => handleOnExpand(!expand)}>
            {expand ? (
              <SSIconCollapse height={15} width={15} />
            ) : (
              <SSIconExpand height={15} width={15} />
            )}
          </SSIconButton>
        </SSHStack>
        {!isMultiAddressWatchOnly && (
          <SSHStack gap="sm">
            <SSText color="muted" uppercase>
              {t('receive.path')}
            </SSText>
            <SSText>{addressPath}</SSText>
          </SSHStack>
        )}
        <SSHStack>
          <SSIconButton
            onPress={() =>
              router.navigate(
                `/signer/bitcoin/account/${account.id}/addressSearch`
              )
            }
          >
            <SSIconSearch height={18} width={18} />
          </SSIconButton>
          <SSIconButton
            onPress={() =>
              setAddressView(addressView === 'table' ? 'list' : 'table')
            }
          >
            {addressView === 'table' ? (
              <SSIconList height={10} width={16} />
            ) : (
              <SSIconTable height={18} width={18} />
            )}
          </SSIconButton>
          <SSSortDirectionToggle
            initialDirection={sortDirection}
            onDirectionChanged={(direction) => setSortDirection(direction)}
          />
        </SSHStack>
      </SSHStack>
      {!isMultiAddressWatchOnly && (
        <SSHStack
          gap="md"
          justifyBetween
          style={addressListStyles.receiveChangeContainer}
        >
          {[t('accounts.receive'), t('accounts.change')].map((type, index) => (
            <SSHStack key={type} style={{ flex: 1, justifyContent: 'center' }}>
              <SSButton
                uppercase
                onPress={() => setChange(index === 1)}
                label={type}
                variant={change === (index === 1) ? 'secondary' : 'default'}
              />
            </SSHStack>
          ))}
        </SSHStack>
      )}
      <SSAddressExposureBanner
        account={account}
        summary={exposureSummary}
        filter={activeExposureFilter}
        onFilterChange={setExposureFilter}
        privacyMode={privacyMode}
      />
      {addressView === 'table' && (
        <SSAddressTable
          addresses={visibleAddresses}
          renderItem={renderItem}
          isMultiAddressWatchOnly={isMultiAddressWatchOnly}
          isLoadingAddresses={isLoadingAddresses}
          onLoadMore={loadMoreAddresses}
        />
      )}
      {addressView === 'list' && (
        <SSAddressList
          addresses={visibleAddresses}
          accountId={account.id}
          exposureByAddress={exposureSummary.byAddress}
          isMultiAddressWatchOnly={isMultiAddressWatchOnly}
          isLoadingAddresses={isLoadingAddresses}
          onLoadMore={loadMoreAddresses}
          privacyMode={privacyMode}
        />
      )}
      {isMultiAddressWatchOnly && (
        <SSButton
          variant="outline"
          uppercase
          style={{ marginTop: 10 }}
          label={t('address.list.btn.manage')}
          onPress={() =>
            router.navigate(
              `/signer/bitcoin/account/${account.id}/settings/manageAddresses`
            )
          }
        />
      )}
    </View>
  )
}

type SpendableOutputsProps = {
  account: Account
  handleOnRefresh: () => Promise<void>
  handleOnCheckAll: () => Promise<void>
  handleOnForceRescan: () => Promise<void>
  handleOnExpand: (state: boolean) => void
  expand: boolean
  refreshing: boolean
  syncStatus?: Account['syncStatus']
  tasksDone?: number
  totalTasks?: number
  transactionsFound?: number
  currentBlockTimeSec?: number
  scanFromTimeSec?: number
}

type SpendableOutputListRow =
  | { key: string; type: 'header'; title: string }
  | { key: string; type: 'utxo'; utxo: Utxo }

function SpendableOutputs({
  account,
  handleOnRefresh,
  handleOnCheckAll,
  handleOnForceRescan,
  handleOnExpand,
  expand,
  refreshing,
  syncStatus,
  tasksDone,
  totalTasks,
  transactionsFound,
  currentBlockTimeSec,
  scanFromTimeSec
}: SpendableOutputsProps) {
  const display = useDisplayPreferences()
  const router = useRouter()
  const { width, height } = useWindowDimensions()
  const nowMs = useNow()

  const [view, setView] = useState('list')
  const [filter, setFilter] = useState<UtxoListFilter>(DEFAULT_UTXO_LIST_FILTER)
  const [controlsModalVisible, setControlsModalVisible] = useState(false)
  const [groupMode, sortField, sortDirection, setGroupMode, setSort] =
    useUtxoListControlsStore(
      useShallow((state) => [
        state.groupMode,
        state.sortField,
        state.sortDirection,
        state.setGroupMode,
        state.setSort
      ])
    )

  const halfHeight = height / 2
  // Matches styles/layout.ts mainContainer.paddingHorizontal ('6%')
  const horizontalPaddingPx = width * 0.06
  const GRAPH_HEIGHT = halfHeight
  const GRAPH_WIDTH = width

  const excludedOutpoints = account.excludedUtxoOutpoints ?? []
  const excludedOutpointSet = new Set(excludedOutpoints)
  const excludedCount = excludedOutpoints.length
  const totalBalance = sumUtxoValues(
    applyUtxoDenylist(account.utxos, excludedOutpointSet)
  )
  const isSyncing = syncStatus === 'syncing'
  const activityLabels = activityToolbarLabels({
    lastSyncedAt: account.lastSyncedAt,
    nowMs,
    syncProgress: account.syncProgress,
    syncStatus
  })

  const groups = prepareUtxoList({
    excludedOutpoints,
    filter,
    groupMode,
    hideExcluded: false,
    sortDirection,
    sortField,
    utxos: account.utxos
  })

  const listRows: SpendableOutputListRow[] = []
  for (const group of groups) {
    if (groupMode !== 'none') {
      listRows.push({
        key: `header:${group.key}`,
        title: groupDisplayTitle(groupMode, group.key, group.title),
        type: 'header'
      })
    }
    for (const utxo of group.utxos) {
      listRows.push({
        key: getUtxoOutpoint(utxo),
        type: 'utxo',
        utxo
      })
    }
  }

  const visibleUtxos = groups.flatMap((group) => group.utxos)

  const controlsActive =
    filter.keychain !== 'all' ||
    filter.label !== 'all' ||
    filter.script !== 'all' ||
    filter.tag !== 'all' ||
    groupMode !== 'none'

  function handleOnDirectionChanged(
    field: UtxoSortField,
    direction: Direction
  ) {
    setSort(field, direction)
  }

  function setKeychainFilter(keychain: UtxoKeychainFilter) {
    setFilter((prev) => ({ ...prev, keychain }))
  }

  function setLabelFilter(label: UtxoLabelFilter) {
    setFilter((prev) => ({ ...prev, label }))
  }

  function setTagFilter(tag: UtxoTagFilter) {
    setFilter((prev) => ({ ...prev, tag }))
  }

  function setScriptFilter(script: UtxoScriptFilter) {
    setFilter((prev) => ({ ...prev, script }))
  }

  return (
    <View style={{ flex: 1, paddingHorizontal: '6%', paddingTop: 0 }}>
      <AccountActivityToolbar
        isSyncing={isSyncing}
        labels={activityLabels}
        lastFullCheckAt={account.lastFullCheckAt}
        lastSyncedAt={account.lastSyncedAt}
        nowMs={nowMs}
        onCheckAll={handleOnCheckAll}
        onDeepRescan={handleOnForceRescan}
        leftActions={
          <SSHStack>
            <SSIconButton
              onPress={() => handleOnRefresh()}
              onLongPress={() => handleOnForceRescan()}
            >
              <SSIconRefresh height={16} width={19} />
            </SSIconButton>
            <SSIconButton onPress={() => handleOnExpand(!expand)}>
              {expand ? (
                <SSIconCollapse height={15} width={15} />
              ) : (
                <SSIconExpand height={15} width={16} />
              )}
            </SSIconButton>
          </SSHStack>
        }
        rightActions={
          <SSHStack gap="sm">
            <SSIconButton
              onPress={() => setControlsModalVisible(true)}
              style={styles.excludeToolbarButton}
            >
              <SSIconFilter height={16} width={16} />
              {controlsActive ? (
                <View style={styles.controlsActiveDot} />
              ) : null}
            </SSIconButton>
            {view === 'list' ? (
              <SSIconButton onPress={() => setView('bubbles')}>
                <SSIconBubbles height={15} width={15} />
              </SSIconButton>
            ) : (
              <SSIconButton onPress={() => setView('list')}>
                <SSIconList height={15} width={15} />
              </SSIconButton>
            )}
            <SSIconButton
              onPress={() =>
                router.navigate(
                  `/signer/bitcoin/account/${account.id}/signAndSend/excludeUtxos`
                )
              }
              style={styles.excludeToolbarButton}
            >
              <SSIconExclude height={16} width={16} />
              {excludedCount > 0 ? (
                <View style={styles.excludeToolbarBadge}>
                  <SSText size="xxs" style={styles.excludeToolbarBadgeText}>
                    {excludedCount}
                  </SSText>
                </View>
              ) : null}
            </SSIconButton>
          </SSHStack>
        }
      />
      <SyncScanStats
        syncStatus={syncStatus}
        tasksDone={tasksDone}
        totalTasks={totalTasks}
        transactionsFound={transactionsFound}
        currentBlockTimeSec={currentBlockTimeSec}
        scanFromTimeSec={scanFromTimeSec}
      />
      <SSHStack
        gap="sm"
        style={{
          alignItems: 'center',
          borderBottomColor: Colors.gray[900],
          borderBottomWidth: 1,
          justifyContent: 'flex-end',
          paddingBottom: 8
        }}
      >
        {UTXO_SORT_FIELDS.map((field) => (
          <SSSortDirectionToggle
            key={field}
            label={utxoSortFieldLabel(field)}
            active={sortField === field}
            direction={sortField === field ? sortDirection : undefined}
            onDirectionChanged={(direction) =>
              handleOnDirectionChanged(field, direction)
            }
          />
        ))}
      </SSHStack>
      {view === 'list' ? (
        <View style={styles.listWithLoader}>
          <FlashList
            data={listRows}
            keyExtractor={(item) => item.key}
            maintainVisibleContentPosition={LIST_VISIBLE_CONTENT_POSITION}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleOnRefresh}
                tintColor={Colors.transparent}
                colors={[Colors.transparent]}
                progressBackgroundColor={Colors.transparent}
                progressViewOffset={9999}
              />
            }
            renderItem={({ item }) => {
              if (item.type === 'header') {
                return (
                  <View style={styles.groupHeader}>
                    <SSText size="xs" color="muted" uppercase>
                      {item.title}
                    </SSText>
                  </View>
                )
              }
              const idx = account.addresses.findIndex(
                (a) =>
                  (a.address || '').trim() ===
                  (item.utxo.addressTo || '').trim()
              )
              const addressEntry = idx !== -1 ? account.addresses[idx] : null
              const addressIndex =
                addressEntry !== null ? (addressEntry.index ?? idx) : undefined
              return (
                <SSVStack gap="xs" style={{ paddingVertical: 4 }}>
                  <SSUtxoCard
                    {...display}
                    utxo={item.utxo}
                    totalBalance={totalBalance}
                    addressIndex={addressIndex}
                    excluded={isUtxoExcluded(item.utxo, excludedOutpointSet)}
                    onPress={() =>
                      router.navigate(
                        `/signer/bitcoin/account/${account.id}/transaction/${item.utxo.txid}/utxo/${item.utxo.vout}`
                      )
                    }
                    onToggleExcluded={() =>
                      toggleUtxoExcluded(account.id, item.utxo)
                    }
                  />
                </SSVStack>
              )
            }}
            contentContainerStyle={{ paddingBottom: 16 }}
          />
          {refreshing && syncStatus !== 'syncing' ? (
            <View style={styles.loaderOverlay} pointerEvents="none">
              <SSLoader size={32} />
            </View>
          ) : null}
        </View>
      ) : (
        <View style={{ flex: 1, marginHorizontal: -horizontalPaddingPx }}>
          <SSBubbleChart
            utxos={visibleUtxos}
            canvasSize={{ height: GRAPH_HEIGHT, width: GRAPH_WIDTH }}
            inputs={[]}
            groupMode={groupMode}
            privacyMode={display.privacyMode}
            onPress={({ txid, vout }: Utxo) =>
              router.navigate(
                `/signer/bitcoin/account/${account.id}/transaction/${txid}/utxo/${vout}`
              )
            }
          />
        </View>
      )}
      <SSButton
        variant="outline"
        style={styles.utxoFlowButton}
        label={t('utxoFlow.manage')}
        onPress={() =>
          router.navigate(`/signer/bitcoin/account/${account.id}/utxoFlow`)
        }
      />
      <SSUtxoListControlsModal
        visible={controlsModalVisible}
        filter={filter}
        groupMode={groupMode}
        onClose={() => setControlsModalVisible(false)}
        onReset={() => {
          setFilter(DEFAULT_UTXO_LIST_FILTER)
          setGroupMode('none')
        }}
        onKeychainChange={setKeychainFilter}
        onLabelChange={setLabelFilter}
        onScriptChange={setScriptFilter}
        onTagChange={setTagFilter}
        onGroupModeChange={setGroupMode}
      />
    </View>
  )
}

type MempoolTransactionActionsProps = {
  account: Account
  transaction: Transaction
}

function MempoolTransactionActions({
  account,
  transaction
}: MempoolTransactionActionsProps) {
  const router = useRouter()
  const backend = useBlockchainStore(
    (state) => state.configs[state.selectedNetwork].server.backend
  )
  const isArkBoardFunding = useArkStore((state) =>
    state.boardFundingTxids.includes(transaction.id)
  )
  const { actions } = getFeeReplacementOptions({
    account,
    backend,
    isArkBoardFunding,
    ownedOutpoints: buildOwnedOutpoints(account),
    tx: transaction
  })

  function openFeeReplacement(kind: FeeReplacementKind) {
    router.navigate(
      `/signer/bitcoin/account/${account.id}/transaction/${transaction.id}/feeReplacement?kind=${kind}`
    )
  }

  function handleReplaceByFee() {
    openFeeReplacement('bump')
  }

  function handleAccelerate() {
    openFeeReplacement('cpfp')
  }

  if (!actions.bump && !actions.cpfp) {
    return null
  }

  return (
    <SSHStack gap="sm">
      {actions.bump ? (
        <SSButton
          label={t('bitcoin.rbf')}
          variant="outline"
          style={{ flex: 1 }}
          onPress={handleReplaceByFee}
        />
      ) : null}
      {actions.cpfp ? (
        <SSButton
          label={t('bitcoin.accelerate')}
          variant="outline"
          style={{ flex: 1 }}
          onPress={handleAccelerate}
        />
      ) : null}
    </SSHStack>
  )
}

function SatsInMempool({
  account,
  blockchainHeight
}: {
  account: Account
  blockchainHeight: number
}) {
  const display = useDisplayPreferences()
  const router = useRouter()
  const automaticTagsByTxid = getAutomaticTagsByTxid(account)

  const mempoolTransactions = useMemo(
    () =>
      annotateTransactionsWithWalletOwnership(
        account.transactions,
        account.addresses,
        account.utxos
      ).filter((tx) => !tx.blockHeight),
    [account.addresses, account.transactions, account.utxos]
  )

  if (mempoolTransactions.length === 0) {
    return (
      <View style={{ flex: 1, paddingHorizontal: '6%' }}>
        <SSVStack style={{ alignItems: 'center', flex: 1, paddingTop: 50 }}>
          <SSText color="muted">{t('accounts.noSatsOnMempool')}</SSText>
        </SSVStack>
      </View>
    )
  }

  return (
    <View style={{ flex: 1, paddingHorizontal: '6%' }}>
      <FlashList
        data={mempoolTransactions}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <SSVStack gap="sm" style={{ paddingBottom: 16 }}>
            <SSTransactionCard
              {...display}
              transaction={item}
              automaticTags={automaticTagsByTxid.get(item.id)}
              blockHeight={blockchainHeight}
              expand={false}
              onPress={() =>
                router.navigate(
                  `/signer/bitcoin/account/${account.id}/transaction/${item.id}`
                )
              }
              onOpenFiatSettings={() =>
                router.navigate('/settings/features/fiatData')
              }
            />
            <MempoolTransactionActions account={account} transaction={item} />
            <SSSeparator />
          </SSVStack>
        )}
      />
    </View>
  )
}

function LockedAccountGate({ account }: { account: Account }) {
  const passwordPrompt = useAccountPasswordPrompt()

  function handleUnlock() {
    void passwordPrompt.requestAccountUnlock(
      account.id,
      t('accountPassword.prompt.accessAccount')
    )
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSHStack gap="sm">
              <SSText uppercase>{account.name}</SSText>
              <SSIconLock height={16} width={12} />
            </SSHStack>
          )
        }}
      />
      <SSMainLayout>
        <SSVStack
          itemsCenter
          gap="lg"
          style={{ flex: 1, justifyContent: 'center' }}
        >
          <SSIconLock height={32} width={24} />
          <SSText center size="lg" weight="bold">
            {account.name}
          </SSText>
          <SSText center color="muted">
            {t('accountPassword.prompt.accessAccount')}
          </SSText>
          <SSButton
            label={t('accountPassword.prompt.unlock')}
            variant="secondary"
            onPress={handleUnlock}
          />
        </SSVStack>
      </SSMainLayout>
      <SSAccountPasswordPrompt
        visible={passwordPrompt.prompt.visible}
        reason={passwordPrompt.prompt.reason}
        error={passwordPrompt.prompt.error}
        locked={passwordPrompt.prompt.locked}
        submitting={passwordPrompt.prompt.submitting}
        onSubmit={passwordPrompt.submit}
        onCancel={passwordPrompt.cancel}
      />
    </>
  )
}

export default function AccountView() {
  const { id } = useLocalSearchParams<AccountSearchParams>()
  const account = useAccountsStore((state) =>
    state.accounts.find((a) => a.id === id)
  )
  const isVaultUnlocked = useAccountVaultSessionStore(
    (state) => state.unlockedVaults[id] !== undefined
  )

  if (!account) {
    return <Redirect href="/" />
  }
  if (account.passwordProtected && !isVaultUnlocked) {
    return <LockedAccountGate account={account} />
  }
  return <UnlockedAccountView />
}

function UnlockedAccountView() {
  const router = useRouter()
  const { id } = useLocalSearchParams<AccountSearchParams>()
  const { width } = useWindowDimensions()

  const [updateAccount, account] = useAccountsStore(
    useShallow((state) => [
      state.updateAccount,
      state.accounts.find((a) => a.id === id)
    ])
  )
  const syncStatus = account?.syncStatus
  const {
    tasksDone,
    totalTasks,
    transactionsFound,
    currentBlockTimeSec,
    scanFromTimeSec
  } = account?.syncProgress ?? {}

  const server = useBlockchainStore(
    (state) => state.configs[state.selectedNetwork].server
  )

  const hasUnreadMessages = useMemo(
    () => account?.nostr?.dms?.some((dm) => dm.read === false) ?? false,
    [account?.nostr?.dms]
  )

  const wallet = useGetAccountWallet(id)
  const reloadWallet = useAccountWalletReload(id)
  const watchOnlyWalletAddress = useGetAccountAddress(id)

  const isMultiAddressWatchOnly = useMemo(
    () =>
      account &&
      account.keys.length > 1 &&
      account.keys[0].creationType === 'importAddress',
    [account]
  )

  const {
    btcPrice,
    currencyUnit,
    fiatCurrency,
    fiatEnabled,
    privacyMode,
    useZeroPadding
  } = useDisplayPreferences()
  const fetchPrices = usePriceStore((state) => state.fetchPrices)
  const { fiatPriceApiUrl, showCurrentFiat } = useFiatData()
  const [lastKnownBlockHeight, connectionMode, autoConnectDelay] =
    useBlockchainStore(
      useShallow((state) => [
        state.lastKnownBlockHeight,
        state.configs[state.selectedNetwork].config.connectionMode,
        state.configs[state.selectedNetwork].config.timeDiffBeforeAutoSync
      ])
    )
  const { checkAllAccountAddresses, syncAccountWithWallet } =
    useSyncAccountWithWallet()
  const { syncAccountWithAddress } = useSyncAccountWithAddress()

  const [refreshing, setRefreshing] = useState(false)
  const [expand, setExpand] = useState(false)
  const [change, setChange] = useState(false)
  const [sortDirectionDerivedAddresses, setSortDirectionDerivedAddresses] =
    useState<Direction>('asc')
  const blockchainHeight = lastKnownBlockHeight

  const tabs = [
    { key: 'totalTransactions' },
    { key: 'derivedAddresses' },
    { key: 'spendableOutputs' },
    { key: 'satsInMempool' }
  ]
  const [tabIndex, setTabIndex] = useState(0)
  const handleTabIndexChange = useCallback((index: number) => {
    setTabIndex(index)
  }, [])
  const animationValue = useSharedValue(0)

  const [connectionStatus, , serverPrivacy, connectionParts] =
    useVerifyConnection()
  const {
    blockHeight: networkBlockHeight,
    nextBlockFee,
    blockHeightSource,
    refetchNetworkInfo
  } = useNetworkInfo()
  const isNostrAllowed = useServiceAccess('nostr', account?.network)

  const closePasteModalRef = useRef<() => void>(() => {
    // set after useContentHandler; avoids circular hook order
  })

  const bitcoinContentHandler = useBitcoinContentHandler({
    account,
    accountId: id,
    closePasteModal: () => {
      closePasteModalRef.current()
    },
    onError: toast.error,
    onInfo: toast.info,
    onSuccess: toast.success
  })

  const contentHandler = useContentHandler({
    context: 'bitcoin',
    onContentScanned: bitcoinContentHandler.handleContentScanned,
    receiveHref: {
      params: { id },
      pathname: '/signer/bitcoin/account/[id]/receive'
    },
    sendHref: {
      params: { id },
      pathname: '/signer/bitcoin/account/[id]/signAndSend/selectUtxoList'
    }
  })

  const { closeCameraModal, closeNFCModal, closePasteModal } = contentHandler

  useEffect(() => {
    closePasteModalRef.current = closePasteModal
  }, [closePasteModal])

  useFocusEffect(
    useCallback(
      () => () => {
        closeCameraModal()
        closeNFCModal()
        closePasteModal()
      },
      [closeCameraModal, closeNFCModal, closePasteModal]
    )
  )

  const hasNostrReady = Boolean(
    account?.nostr?.autoSync &&
    account?.nostr?.relays?.length &&
    account?.nostr?.deviceNsec &&
    account?.nostr?.deviceNpub
  )

  // Keep the Nostr subscription open for the entire account session.
  // index.tsx stays mounted (not just focused) while navigating deeper into
  // the account stack, so useEffect cleanup only fires on true account exit.
  // Only id and readiness restart it: the service reads the latest account
  // from the store, so label or DM updates must not resubscribe.
  useEffect(() => {
    if (isNostrAllowed && hasNostrReady && id) {
      void nostrSyncService.startSync(id)
    }

    return () => {
      if (id) {
        void nostrSyncService.stopSync(id)
      }
    }
  }, [id, hasNostrReady, isNostrAllowed])

  // Memoize headerRight so React Navigation doesn't receive a new function
  // reference on every DM update, which would interrupt in-progress tap gestures.
  const headerRight = useCallback(
    () => (
      <SSHStack gap="none">
        {account?.nostr?.autoSync && (
          <SSIconButton
            style={HEADER_CHROME_HIT_BOX}
            onPress={() =>
              router.navigate(
                `/signer/bitcoin/account/${id}/settings/nostr/devicesGroupChat`
              )
            }
          >
            <View style={addressListStyles.unreadBadgeWrapper}>
              <SSIconChatBubble height={15} width={15} />
              {hasUnreadMessages && (
                <View
                  pointerEvents="none"
                  style={addressListStyles.unreadBadgeDot}
                />
              )}
            </View>
          </SSIconButton>
        )}
        <SSIconButton
          style={[
            HEADER_CHROME_HIT_BOX,
            { marginRight: -HEADER_CHROME_EDGE_NUDGE }
          ]}
          onPress={() =>
            router.navigate(`/signer/bitcoin/account/${id}/settings`)
          }
        >
          <SSIconKeys height={20} width={20} />
        </SSIconButton>
      </SSHStack>
    ),
    [account?.nostr?.autoSync, hasUnreadMessages, id, router] // eslint-disable-line react-hooks/exhaustive-deps
  )

  function animateTransition(expandState: boolean) {
    animationValue.set(
      withTiming(expandState ? 1 : 0, {
        duration: 300,
        easing: Easing.inOut(Easing.ease)
      })
    )
  }

  async function refreshAccount(depth: RefreshDepth) {
    if (!account) {
      return
    }

    const isImportAddress = account.keys[0].creationType === 'importAddress'

    if (isImportAddress && !watchOnlyWalletAddress) {
      return
    }
    if (!isImportAddress && !wallet) {
      await reloadWallet()
      return
    }

    try {
      const updatedAccount = await runRefreshAccountSync({
        account,
        checkAllAccountAddresses,
        depth,
        isImportAddress,
        syncAccountWithAddress,
        syncAccountWithWallet,
        wallet
      })
      if (updatedAccount) {
        updateAccount(updatedAccount)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    }
  }

  function refreshAccountLabels() {
    if (!account) {
      return
    }
    if (account.nostr?.autoSync) {
      void nostrSyncService.fetchOnce(account.id)
    }
  }

  async function refreshWithDepth(depth: RefreshDepth) {
    setRefreshing(true)
    await Promise.all([
      fetchPrices(fiatPriceApiUrl),
      refetchNetworkInfo(),
      refreshAccount(depth)
    ])
    refreshAccountLabels()
    setRefreshing(false)
  }

  function handleOnRefresh() {
    return refreshWithDepth('auto')
  }

  function handleOnCheckAll() {
    return refreshWithDepth('all')
  }

  function handleOnForceRescan() {
    const isImportAddress = account?.keys[0]?.creationType === 'importAddress'
    if (isImportAddress) {
      return refreshWithDepth('auto')
    }
    toast.info(t('account.sync.fullRescanStarted'))
    return refreshWithDepth('deep')
  }

  function handleOnExpand(state: boolean) {
    setExpand(state)
    animateTransition(state)
  }

  const hasWallet = Boolean(wallet)

  // The wallet can load after the screen opens, and again after a rescan.
  useEffect(() => {
    if (!hasWallet || !account || connectionMode !== 'auto') {
      return
    }

    if (!isAutoSyncDue(account, autoConnectDelay)) {
      return
    }

    void handleOnRefresh()
  }, [hasWallet]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!account) {
    return <Redirect href="/" />
  }

  const accountTotalBalance = getAccountBalance(account)
  const balanceTextSize =
    accountTotalBalance > 1_000_000_000 ? ('4xl' as const) : ('6xl' as const)

  const renderScene = ({
    route
  }: SceneRendererProps & { route: { key: string } }) => {
    switch (route.key) {
      case 'totalTransactions': {
        return (
          <TotalTransactions
            account={account}
            handleOnRefresh={handleOnRefresh}
            handleOnCheckAll={handleOnCheckAll}
            handleOnForceRescan={handleOnForceRescan}
            handleOnExpand={handleOnExpand}
            expand={expand}
            refreshing={refreshing}
            blockchainHeight={blockchainHeight}
            syncStatus={syncStatus}
            tasksDone={tasksDone}
            totalTasks={totalTasks}
            transactionsFound={transactionsFound}
            currentBlockTimeSec={currentBlockTimeSec}
            scanFromTimeSec={scanFromTimeSec}
          />
        )
      }
      case 'derivedAddresses': {
        return (
          <DerivedAddresses
            account={account}
            handleOnExpand={handleOnExpand}
            setChange={setChange}
            expand={expand}
            change={change}
            setSortDirection={setSortDirectionDerivedAddresses}
            sortDirection={sortDirectionDerivedAddresses}
          />
        )
      }
      case 'spendableOutputs': {
        return (
          <SpendableOutputs
            account={account}
            handleOnRefresh={handleOnRefresh}
            handleOnCheckAll={handleOnCheckAll}
            handleOnForceRescan={handleOnForceRescan}
            handleOnExpand={handleOnExpand}
            expand={expand}
            refreshing={refreshing}
            syncStatus={syncStatus}
            tasksDone={tasksDone}
            totalTasks={totalTasks}
            transactionsFound={transactionsFound}
            currentBlockTimeSec={currentBlockTimeSec}
            scanFromTimeSec={scanFromTimeSec}
          />
        )
      }
      case 'satsInMempool': {
        return (
          <SatsInMempool
            account={account}
            blockchainHeight={blockchainHeight}
          />
        )
      }
      default: {
        return null
      }
    }
  }

  // TODO: Handle tab indicator | https://reactnavigation.org/docs/tab-view/#renderindicator
  const renderTab = () => {
    const isImportAddress = account.keys[0].creationType === 'importAddress'
    const tabWidth =
      isImportAddress && account.keys.length === 1 ? '33.33%' : '25%'

    if (expand) {
      return null
    }

    return (
      <SSHStack
        gap="none"
        style={{ paddingHorizontal: '6%', paddingVertical: 8 }}
      >
        <SSActionButton
          style={{ width: tabWidth }}
          onPress={() => handleTabIndexChange(0)}
        >
          <SSVStack gap="none">
            <SSText center size="lg">
              {account.summary.numberOfTransactions}
            </SSText>
            <SSText center color="muted" style={{ lineHeight: 12 }}>
              {t('accounts.totalTransactions')}
            </SSText>
            {tabIndex === 0 && (
              <View
                style={{
                  alignSelf: 'center',
                  backgroundColor: Colors.white,
                  bottom: -12,
                  height: 2,
                  position: 'absolute',
                  width: '100%'
                }}
              />
            )}
          </SSVStack>
        </SSActionButton>
        {(!isImportAddress || account.keys.length > 1) && (
          <SSActionButton
            style={{ width: tabWidth }}
            onPress={() => handleTabIndexChange(1)}
          >
            <SSVStack gap="none">
              <SSText center size="lg">
                {account.summary.numberOfAddresses}
              </SSText>
              <SSText center color="muted" style={{ lineHeight: 12 }}>
                {isMultiAddressWatchOnly
                  ? t('accounts.watchedAddresses')
                  : t('accounts.derivedAddresses')}
              </SSText>
              {tabIndex === 1 && (
                <View
                  style={{
                    alignSelf: 'center',
                    backgroundColor: Colors.white,
                    bottom: -12,
                    height: 2,
                    position: 'absolute',
                    width: '100%'
                  }}
                />
              )}
            </SSVStack>
          </SSActionButton>
        )}
        <SSActionButton
          style={{ width: tabWidth }}
          onPress={() => handleTabIndexChange(2)}
        >
          <SSVStack gap="none">
            <SSText center size="lg">
              {getAccountSpendableUtxoCount(account)}
            </SSText>
            <SSText center color="muted" style={{ lineHeight: 12 }}>
              {t('accounts.spendableOutputs')}
            </SSText>
            {tabIndex === 2 && (
              <View
                style={{
                  alignSelf: 'center',
                  backgroundColor: Colors.white,
                  bottom: -12,
                  height: 2,
                  position: 'absolute',
                  width: '100%'
                }}
              />
            )}
          </SSVStack>
        </SSActionButton>
        <SSActionButton
          style={{ width: tabWidth }}
          onPress={() => handleTabIndexChange(3)}
        >
          <SSVStack gap="none">
            <SSText center size="lg">
              {privacyMode
                ? PRIVACY_MASK
                : formatNumber(account.summary.satsInMempool, 0, false, ',')}
            </SSText>
            <SSText center color="muted" style={{ lineHeight: 12 }}>
              {t('accounts.satsInMempool')}
            </SSText>
            {tabIndex === 3 && (
              <View
                style={{
                  alignSelf: 'center',
                  backgroundColor: Colors.white,
                  bottom: -12,
                  height: 2,
                  position: 'absolute',
                  width: '100%'
                }}
              />
            )}
          </SSVStack>
        </SSActionButton>
      </SSHStack>
    )
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerBackground: () => (
            <View
              style={{
                alignItems: 'center',
                backgroundColor: Colors.gray[950],
                height: '100%',
                justifyContent: 'center'
              }}
            />
          ),
          headerRight,
          headerTitle: () => (
            <SSHStack gap="sm">
              <SSText uppercase>{account.name}</SSText>
              {account.policyType === 'watchonly' && (
                <SSIconEyeOn stroke="#fff" height={16} width={16} />
              )}
              {account.passwordProtected && (
                <SSIconButton
                  accessibilityLabel={t('accountPassword.lockAccount')}
                  onPress={async () => {
                    await lockAccountVaultFlow(account.id)
                    router.replace('/signer/bitcoin/accountList')
                  }}
                >
                  <SSIconLock height={16} width={12} />
                </SSIconButton>
              )}
            </SSHStack>
          )
        }}
      />
      <SSMainLayout style={{ paddingHorizontal: 0, paddingTop: 0 }}>
        <SSVStack
          gap="none"
          style={{ alignItems: 'center', paddingHorizontal: '6%' }}
        >
          <SSPressable
            onPress={() => router.navigate('/settings/network/server')}
          >
            <SSHStack style={{ gap: 0, justifyContent: 'center' }}>
              <SSConnectionStatusIndicator
                isOnion={connectionParts.isOnion}
                privacy={serverPrivacy}
                status={connectionStatus}
              />
              <SSHStack gap="xs" style={{ alignItems: 'center' }}>
                <SSText
                  size="xxs"
                  uppercase
                  style={{
                    color:
                      connectionStatus === 'connected'
                        ? Colors.gray['200']
                        : Colors.gray['450']
                  }}
                >
                  {`${connectionParts.network} - ${connectionParts.name}`}
                </SSText>
                <SSText
                  size="xxs"
                  uppercase
                  style={{
                    color: Colors.gray['500']
                  }}
                >
                  {connectionParts.url}
                  {connectionParts.mode ? ` [${connectionParts.mode}]` : ''}
                </SSText>
              </SSHStack>
            </SSHStack>
          </SSPressable>
          <SSBlockFeePriceRow
            blockHeight={networkBlockHeight}
            btcPrice={btcPrice}
            fiatCurrency={fiatCurrency}
            nextBlockFee={nextBlockFee}
            blockHeightSource={blockHeightSource}
            onPress={() =>
              router.navigate({
                params: { network: account.network },
                pathname: '/explorer/chaintip'
              })
            }
          />
        </SSVStack>
        {!expand && (
          <Animated.View style={{ paddingHorizontal: '6%', paddingTop: 20 }}>
            <SSVStack itemsCenter gap="none">
              <SSVStack itemsCenter gap="none" style={{ paddingBottom: 12 }}>
                <SSHStack gap="xs" style={{ alignItems: 'baseline' }}>
                  <SSAmountDisplay
                    privacyMode={privacyMode}
                    amount={accountTotalBalance}
                    decimals={0}
                    useZeroPadding={useZeroPadding}
                    currency={currencyUnit}
                    textSize={balanceTextSize}
                    weight="ultralight"
                    letterSpacing={Typography.amountLetterSpacing.header}
                    unitSize="xl"
                  />
                </SSHStack>
                {showCurrentFiat ? (
                  <SSHStack gap="xs" style={{ alignItems: 'baseline' }}>
                    <SSText color="muted">
                      {privacyMode
                        ? '••••'
                        : formatNumber(
                            satsToFiat(
                              accountTotalBalance,
                              btcPrice,
                              fiatEnabled
                            ),
                            2
                          )}
                    </SSText>
                    <SSText size="xs" style={{ color: Colors.gray[500] }}>
                      {fiatCurrency}
                    </SSText>
                  </SSHStack>
                ) : null}
              </SSVStack>
              <SSVStack gap="none" widthFull>
                {account.keys[0].creationType !== 'importAddress' && (
                  <SSButtonActionsGroup
                    context="bitcoin"
                    nfcAvailable={contentHandler.nfcAvailable}
                    onSend={contentHandler.handleSend}
                    onPaste={contentHandler.handlePaste}
                    onCamera={contentHandler.handleCamera}
                    onNFC={contentHandler.handleNFC}
                    onReceive={contentHandler.handleReceive}
                  />
                )}
                {account.keys[0].creationType === 'importAddress' &&
                  account.keys.length === 1 && (
                    <SSVStack gap="xs">
                      <SSText center color="muted" size="xs">
                        {t('receive.address').toUpperCase()}
                      </SSText>
                      <SSAddressDisplay
                        variant="outline"
                        style={{ lineHeight: 14 }}
                        address={watchOnlyWalletAddress || ''}
                      />
                    </SSVStack>
                  )}
              </SSVStack>
            </SSVStack>
          </Animated.View>
        )}
        {/* ── Birthday nudge for RPC imported wallets ──────────────── */}
        {syncStatus !== 'syncing' &&
          server?.backend === 'rpc' &&
          account?.keys[0]?.creationType !== 'generateMnemonic' &&
          account?.keys[0]?.creationType !== 'importAddress' &&
          !account?.birthdayDate && (
            <View style={{ marginTop: 4, paddingHorizontal: '6%' }}>
              <SSPressable
                onPress={() =>
                  router.navigate({
                    params: { id },
                    pathname: '/signer/bitcoin/account/[id]/settings/birthday'
                  })
                }
              >
                <SSText center size="xxs" style={{ color: Colors.warning }}>
                  {t('account.birthdayDate.nudge')}
                </SSText>
              </SSPressable>
            </View>
          )}
        <View style={{ flex: 1 }}>
          <TabView
            swipeEnabled={false}
            navigationState={{ index: tabIndex, routes: tabs }}
            renderScene={renderScene}
            renderTabBar={renderTab}
            onIndexChange={handleTabIndexChange}
            initialLayout={{ width }}
            style={{ flex: 1 }}
          />
        </View>
      </SSMainLayout>
      <SSCameraModal
        visible={contentHandler.cameraModalVisible}
        onClose={contentHandler.closeCameraModal}
        onContentScanned={contentHandler.handleContentScanned}
        context="bitcoin"
        title="Scan Bitcoin Content"
      />
      <SSNFCModal
        visible={contentHandler.nfcModalVisible}
        onClose={contentHandler.closeNFCModal}
        onContentRead={contentHandler.handleNFCContentRead}
        mode="read"
      />
      <SSPaste
        visible={contentHandler.pasteModalVisible}
        onClose={contentHandler.closePasteModal}
        onContentPasted={contentHandler.handleContentPasted}
        context="bitcoin"
      />
      <SSModal
        visible={bitcoinContentHandler.uriExceedsBalanceModal !== null}
        showLabel={false}
        onClose={() =>
          bitcoinContentHandler.resolveUriExceedsBalancePrompt('cancel')
        }
      >
        <SSVStack gap="md" style={{ maxWidth: 340 }}>
          <SSText size="lg" weight="medium">
            {t('transaction.bitcoin.uri.exceedsBalance.title')}
          </SSText>
          <SSText color="muted" size="sm">
            {t('transaction.bitcoin.uri.exceedsBalance.message', {
              available:
                bitcoinContentHandler.uriExceedsBalanceModal
                  ?.availableBalanceSats ?? 0,
              requested:
                bitcoinContentHandler.uriExceedsBalanceModal
                  ?.requestedAmountSats ?? 0
            })}
          </SSText>
          <SSVStack gap="sm">
            <SSButton
              label={t(
                'transaction.bitcoin.uri.exceedsBalance.sendWithoutAmount'
              )}
              variant="secondary"
              onPress={() =>
                bitcoinContentHandler.resolveUriExceedsBalancePrompt(
                  'without_amount'
                )
              }
            />
            <SSButton
              label={t('transaction.bitcoin.uri.exceedsBalance.cancel')}
              variant="ghost"
              onPress={() =>
                bitcoinContentHandler.resolveUriExceedsBalancePrompt('cancel')
              }
            />
          </SSVStack>
        </SSVStack>
      </SSModal>
      <SSModal
        visible={bitcoinContentHandler.scannedPrivateKeyModalVisible}
        showLabel={false}
        onClose={() =>
          bitcoinContentHandler.resolveScannedPrivateKeyPrompt('cancel')
        }
      >
        <SSVStack gap="md" style={{ maxWidth: 340 }}>
          <SSText size="lg" weight="medium">
            {t('account.sweep.keyPrompt.title')}
          </SSText>
          <SSText color="muted" size="sm">
            {t('account.sweep.keyPrompt.description', {
              account: account.name
            })}
          </SSText>
          <SSVStack gap="sm">
            <SSButton
              label={t('account.sweep.keyPrompt.sweepToActive', {
                account: account.name
              })}
              variant="secondary"
              onPress={() =>
                bitcoinContentHandler.resolveScannedPrivateKeyPrompt('sweep')
              }
            />
            <SSButton
              label={t('account.sweep.keyPrompt.importNew')}
              variant="outline"
              onPress={() =>
                bitcoinContentHandler.resolveScannedPrivateKeyPrompt('import')
              }
            />
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              onPress={() =>
                bitcoinContentHandler.resolveScannedPrivateKeyPrompt('cancel')
              }
            />
          </SSVStack>
        </SSVStack>
      </SSModal>
    </>
  )
}

const styles = StyleSheet.create({
  activityToolbar: {
    paddingVertical: 16,
    width: '100%'
  },
  activityToolbarCenter: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    minHeight: 18,
    paddingHorizontal: 8
  },
  controlsActiveDot: {
    backgroundColor: Colors.white,
    borderRadius: 3,
    height: 6,
    position: 'absolute',
    right: 0,
    top: 0,
    width: 6
  },
  excludeToolbarBadge: {
    alignItems: 'center',
    backgroundColor: Colors.error,
    borderRadius: 7,
    height: 14,
    justifyContent: 'center',
    minWidth: 14,
    paddingHorizontal: 3,
    position: 'absolute',
    right: -4,
    top: -4
  },
  excludeToolbarBadgeText: {
    color: Colors.white,
    lineHeight: 12
  },
  excludeToolbarButton: {
    position: 'relative'
  },
  groupHeader: {
    backgroundColor: Colors.gray[900],
    paddingVertical: 8
  },
  listWithLoader: {
    flex: 1
  },
  loaderOverlay: {
    alignItems: 'center',
    backgroundColor: 'transparent',
    boxShadow: 'none',
    inset: 0,
    justifyContent: 'flex-start',
    paddingTop: 16,
    position: 'absolute'
  },
  syncProgressFill: {
    backgroundColor: Colors.white,
    borderRadius: 1,
    height: 1
  },
  syncProgressTrack: {
    alignSelf: 'center',
    backgroundColor: Colors.gray[700],
    borderRadius: 1,
    height: 1,
    overflow: 'hidden',
    width: '35%'
  },
  syncStats: {
    paddingBottom: 12
  },
  utxoFlowButton: {
    marginTop: Layout.vStack.gap.sm
  }
})

const addressListStyles = StyleSheet.create({
  header: {
    paddingVertical: 4
  },
  receiveChangeContainer: {
    display: 'flex',
    marginTop: 10,
    width: '100%'
  },
  unreadBadgeDot: {
    backgroundColor: Colors.error,
    borderRadius: 5,
    height: 9,
    position: 'absolute',
    right: -4,
    top: -4,
    width: 9
  },
  unreadBadgeWrapper: {
    position: 'relative'
  }
})
