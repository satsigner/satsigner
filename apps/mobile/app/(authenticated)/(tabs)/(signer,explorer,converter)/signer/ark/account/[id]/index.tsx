import { FlashList } from '@shopify/flash-list'
import type { ListRenderItem } from '@shopify/flash-list'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View
} from 'react-native'
import { TabView } from 'react-native-tab-view'
import type { SceneRendererProps } from 'react-native-tab-view'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import {
  SSIconArrowsClockwise,
  SSIconBubbles,
  SSIconChevronRight,
  SSIconCollapse,
  SSIconExpand,
  SSIconList,
  SSIconOffboardCircle,
  SSIconRefresh,
  SSIconSignOut,
  SSIconTriangle
} from '@/components/icons'
import SSActionButton from '@/components/SSActionButton'
import SSAmountDisplay from '@/components/SSAmountDisplay'
import SSArkAddressesView from '@/components/SSArkAddressesView'
import SSArkBalanceBreakdown from '@/components/SSArkBalanceBreakdown'
import SSArkBoardingBanner from '@/components/SSArkBoardingBanner'
import SSArkExitConfirmModal from '@/components/SSArkExitConfirmModal'
import SSArkMovementCard from '@/components/SSArkMovementCard'
import SSArkOnchainWalletNotice from '@/components/SSArkOnchainWalletNotice'
import SSArkRecoveryNotice from '@/components/SSArkRecoveryNotice'
import SSArkRefreshCard from '@/components/SSArkRefreshCard'
import SSArkVtxoCard from '@/components/SSArkVtxoCard'
import SSButton from '@/components/SSButton'
import SSButtonActionsGroup from '@/components/SSButtonActionsGroup'
import SSCameraModal from '@/components/SSCameraModal'
import SSIconButton from '@/components/SSIconButton'
import SSLoader from '@/components/SSLoader'
import SSModal from '@/components/SSModal'
import SSNFCModal from '@/components/SSNFCModal'
import SSPackedBubbleChart from '@/components/SSPackedBubbleChart'
import SSPaste from '@/components/SSPaste'
import SSPressable from '@/components/SSPressable'
import SSSelectionActionBar from '@/components/SSSelectionActionBar'
import SSSortDirectionToggle from '@/components/SSSortDirectionToggle'
import SSText from '@/components/SSText'
import {
  HEADER_CHROME_EDGE_NUDGE,
  HEADER_CHROME_HIT_BOX,
  HEADER_CHROME_SETTINGS_ICON_SIZE
} from '@/constants/headerChrome'
import { PRIVACY_MASK } from '@/constants/privacy'
import { useArkAccount } from '@/hooks/useArkAccount'
import { useArkAddresses } from '@/hooks/useArkAddresses'
import { useArkBalance } from '@/hooks/useArkBalance'
import {
  useArkAutoBoard,
  useArkOnchainBalance,
  useArkServerInfo
} from '@/hooks/useArkBoard'
import { useArkExit } from '@/hooks/useArkExit'
import {
  useArkExitFeeEstimate,
  useArkExitFeeFunding
} from '@/hooks/useArkExitFeeEstimate'
import { useArkExits } from '@/hooks/useArkExits'
import { useArkFeeEstimate } from '@/hooks/useArkFeeEstimate'
import { useArkLabels } from '@/hooks/useArkLabels'
import { useArkMovements } from '@/hooks/useArkMovements'
import { useArkRecovery } from '@/hooks/useArkRecovery'
import { useArkRefresh } from '@/hooks/useArkRefresh'
import { useArkSendNavigation } from '@/hooks/useArkSendNavigation'
import { useArkSwapActiveCount } from '@/hooks/useArkSwaps'
import { useArkSync } from '@/hooks/useArkSync'
import { useArkTipHeight } from '@/hooks/useArkTipHeight'
import { useArkVtxos } from '@/hooks/useArkVtxos'
import { useArkWallet } from '@/hooks/useArkWallet'
import { useContentHandler } from '@/hooks/useContentHandler'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useFetchBitcoinPrice } from '@/hooks/useFetchBitcoinPrice'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useArkStore } from '@/store/ark'
import { Colors, Layout, Typography } from '@/styles'
import type { Direction } from '@/types/logic/sort'
import type { ArkMovement } from '@/types/models/Ark'
import { getArkBalanceBreakdown } from '@/utils/ark'
import { countUsedArkAddresses } from '@/utils/arkAddress'
import {
  getArkWalletLoadErrorMessage,
  getArkWalletLoadRetryMessage
} from '@/utils/arkError'
import {
  countArkVtxosNearExpiry,
  getArkExitsRoute,
  getArkExitStatusLine,
  summarizeArkExits
} from '@/utils/arkExit'
import {
  getArkMovementLabelRef,
  selectArkRefreshes,
  selectArkTransactions,
  sortArkMovements
} from '@/utils/arkMovement'
import {
  arkVtxosToBubbleData,
  buildArkVtxoSections,
  filterSelectableVtxoIds,
  getArkNextExpiryHeight
} from '@/utils/arkVtxo'
import type { ArkVtxoListItem } from '@/utils/arkVtxo'
import { getArkVtxoRoute } from '@/utils/arkVtxoDetail'
import type { DetectedContent } from '@/utils/contentDetector'
import { formatFiatPrice, formatNumber } from '@/utils/format'

const HEADER_ICON_STROKE = '#828282'
const CONTENT_PADDING_HORIZONTAL = Layout.mainContainer.paddingHorizontal
const TAB_WIDTH = '25%'
const VTXOS_TAB_INDEX = 2
const SCENE_LOADER_SIZE = 32
const REFRESH_PROGRESS_VIEW_OFFSET = 9999
const SELECTION_ICON_SIZE = 15
const SELECTION_BAR_CLEARANCE = 160
const STATUS_CHEVRON_SIZE = 8

type ArkTabKey = 'transactions' | 'addresses' | 'vtxos' | 'refreshes'
type ArkTabRoute = { key: ArkTabKey }
type ArkVtxosView = 'list' | 'bubbles'

export default function ArkAccountDetailPage() {
  const { btcPrice, currencyUnit, fiatCurrency, privacyMode, useZeroPadding } =
    useDisplayPreferences()
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { width } = useWindowDimensions()
  const account = useArkAccount(id)
  const [cachedBalance, cachedOnchainBalance, cachedStats, autoBoardDisabled] =
    useArkStore(
      useShallow((state) => [
        state.balances[id],
        state.onchainBalances[id],
        state.stats[id],
        state.autoBoardDisabledIds.includes(id)
      ])
    )

  const walletQuery = useArkWallet(id)
  const balanceQuery = useArkBalance(id)
  const movementsQuery = useArkMovements(id)
  const vtxosQuery = useArkVtxos(id)
  const addressesResult = useArkAddresses(id)
  const labelsQuery = useArkLabels(id)
  const { handleContentReady } = useArkSendNavigation(id)
  const contentHandler = useContentHandler({
    context: 'ark',
    onContentScanned: handleScanned,
    receiveHref: {
      params: { id },
      pathname: '/signer/ark/account/[id]/receive'
    },
    sendHref: { params: { id }, pathname: '/signer/ark/account/[id]/send' }
  })
  useFetchBitcoinPrice()

  const [tabIndex, setTabIndex] = useState(0)
  const [expand, setExpand] = useState(false)
  const [transactionsSortDirection, setTransactionsSortDirection] =
    useState<Direction>('desc')
  const [refreshesSortDirection, setRefreshesSortDirection] =
    useState<Direction>('desc')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [vtxosView, setVtxosView] = useState<ArkVtxosView>('list')
  const [refreshModalVisible, setRefreshModalVisible] = useState(false)
  const [exitModalVisible, setExitModalVisible] = useState(false)

  const refreshMutation = useArkRefresh(id)
  const exitMutation = useArkExit(id)
  const syncMutation = useArkSync(id)
  const recovery = useArkRecovery(id)
  const activeSwapCount = useArkSwapActiveCount(id)
  const exitsQuery = useArkExits(id)
  const tipHeightQuery = useArkTipHeight(id)

  const balance = balanceQuery.data ?? cachedBalance
  const onchainBalanceQuery = useArkOnchainBalance(id)
  const serverInfoQuery = useArkServerInfo(id)
  const breakdown = getArkBalanceBreakdown(
    balance,
    onchainBalanceQuery.data ?? cachedOnchainBalance
  )
  const { boardingSats, totalSats: total } = breakdown
  const requiredBoardConfirmations =
    serverInfoQuery.data?.requiredBoardConfirmations
  const autoBoard = useArkAutoBoard({
    accountId: id,
    enabled: !autoBoardDisabled
  })
  const hasOnchainCoins = autoBoard.confirmedSats + autoBoard.pendingSats > 0
  const totalSize = total > 1_000_000_000 ? '4xl' : '6xl'
  const isLoading =
    (walletQuery.isLoading || balanceQuery.isLoading) && !balance
  const loadError = walletQuery.error ?? balanceQuery.error

  const allMovements = movementsQuery.data ?? []
  const transactions = selectArkTransactions(allMovements)
  const refreshes = selectArkRefreshes(allMovements)
  const vtxos = vtxosQuery.data ?? []
  const vtxoItems = buildArkVtxoSections(vtxos)
  const { addresses } = addressesResult
  const labels = labelsQuery.data ?? {}

  const selectedSpendableIds = filterSelectableVtxoIds(vtxos, selectedIds)
  const selectedVtxos = vtxos.filter((vtxo) =>
    selectedSpendableIds.includes(vtxo.id)
  )
  const hasSelection = selectedSpendableIds.length > 0
  const spendableVtxoIds = vtxos
    .filter((vtxo) => vtxo.spendable)
    .map((vtxo) => vtxo.id)
  const allSpendableSelected =
    spendableVtxoIds.length > 0 &&
    selectedSpendableIds.length === spendableVtxoIds.length
  const refreshFeeQuery = useArkFeeEstimate({
    accountId: id,
    enabled: refreshModalVisible,
    request: { kind: 'refresh', vtxoIds: selectedSpendableIds }
  })
  const exitFeeQuery = useArkExitFeeEstimate({
    accountId: id,
    enabled: exitModalVisible,
    vtxoIds: selectedSpendableIds
  })
  const { funding: exitFunding } = useArkExitFeeFunding({
    accountId: id,
    enabled: exitModalVisible,
    exitBroadcastFeeSats: exitFeeQuery.data?.exitBroadcastFeeSats
  })
  const nearExpiryCount = countArkVtxosNearExpiry(
    selectedVtxos,
    tipHeightQuery.data
  )
  const exitSummary = summarizeArkExits(exitsQuery.data ?? [])
  const exitStatus = getArkExitStatusLine(
    exitSummary,
    balance?.pendingExitSats ?? 0
  )

  const tabConfig: {
    key: ArkTabKey
    label: string
    count: number
  }[] = [
    {
      count: movementsQuery.data
        ? transactions.length
        : (cachedStats?.numberOfTransactions ?? 0),
      key: 'transactions',
      label: t('accounts.totalTransactions')
    },
    {
      count: walletQuery.data
        ? countUsedArkAddresses(addresses)
        : (cachedStats?.numberOfAddresses ?? 0),
      key: 'addresses',
      label: t('ark.tab.addresses')
    },
    {
      count: vtxosQuery.data ? vtxos.length : (cachedStats?.numberOfVtxos ?? 0),
      key: 'vtxos',
      label: t('ark.tab.vtxos')
    },
    {
      count: movementsQuery.data
        ? refreshes.length
        : (cachedStats?.numberOfRefreshes ?? 0),
      key: 'refreshes',
      label: t('ark.tab.refreshes')
    }
  ]
  const routes: ArkTabRoute[] = tabConfig.map((tab) => ({ key: tab.key }))

  function getEmptyLabel(emptyLabel: string) {
    if (walletQuery.isLoading) {
      return t('common.loading')
    }
    return walletQuery.error
      ? getArkWalletLoadErrorMessage(walletQuery.error)
      : emptyLabel
  }

  function syncAccount() {
    syncMutation.mutate()
  }

  function handleSwap() {
    router.navigate({
      params: { id },
      pathname: '/signer/ark/account/[id]/swap'
    })
  }

  function handleExits() {
    router.navigate(getArkExitsRoute(id))
  }

  async function handleScanned(content: DetectedContent) {
    contentHandler.closePasteModal()
    await handleContentReady(content)
  }

  function handleTabChange(index: number) {
    setTabIndex(index)
    setExpand(false)
    if (index !== VTXOS_TAB_INDEX) {
      setSelectedIds([])
    }
  }

  function handleToggleExpand() {
    setExpand((prev) => !prev)
  }

  function handleToggleVtxo(vtxoId: string) {
    setSelectedIds((prev) =>
      prev.includes(vtxoId)
        ? prev.filter((selectedId) => selectedId !== vtxoId)
        : [...prev, vtxoId]
    )
  }

  function handleOpenBoard() {
    router.navigate({
      params: { id },
      pathname: '/signer/ark/account/[id]/settings/board'
    })
  }

  function handleOpenVtxo(vtxoId: string) {
    router.navigate(getArkVtxoRoute(id, vtxoId))
  }

  function handleToggleVtxosView() {
    setVtxosView((prev) => (prev === 'list' ? 'bubbles' : 'list'))
  }

  function handleVtxoBubblePress(vtxoId: string) {
    const vtxo = vtxos.find((item) => item.id === vtxoId)
    if (!vtxo?.spendable) {
      return
    }
    handleToggleVtxo(vtxoId)
  }

  function handleClearSelection() {
    setSelectedIds([])
  }

  function handleToggleSelectAllVtxos() {
    setSelectedIds(allSpendableSelected ? [] : spendableVtxoIds)
  }

  function handleEditAddressLabel(address: string) {
    router.navigate({
      params: { addr: address, id },
      pathname: '/signer/ark/account/[id]/address/[addr]/label'
    })
  }

  function handleOffboardSelected() {
    router.navigate(
      `/signer/ark/account/${id}/settings/offboard?vtxoIds=${encodeURIComponent(
        selectedSpendableIds.join(',')
      )}`
    )
  }

  function handleRefreshSelected() {
    setRefreshModalVisible(true)
  }

  function handleConfirmRefresh() {
    if (selectedSpendableIds.length === 0) {
      toast.error(t('ark.vtxo.emptySpendable'))
      setRefreshModalVisible(false)
      return
    }
    refreshMutation.mutate(selectedSpendableIds, {
      onError: (error) => {
        toast.error(error.message || t('ark.refresh.error'))
      },
      onSuccess: () => {
        toast.success(t('ark.refresh.success'))
      }
    })
    setRefreshModalVisible(false)
    setSelectedIds([])
  }

  function handleEmergencyExitSelected() {
    setExitModalVisible(true)
  }

  function handleConfirmEmergencyExit() {
    if (selectedSpendableIds.length === 0) {
      toast.error(t('ark.vtxo.emptySpendable'))
      setExitModalVisible(false)
      return
    }
    exitMutation.mutate(selectedSpendableIds, {
      onError: (error) => {
        toast.error(error.message || t('ark.exit.error'))
      },
      onSuccess: () => {
        toast.success(t('ark.exit.success'))
        setSelectedIds([])
        setExitModalVisible(false)
        router.navigate(getArkExitsRoute(id))
      }
    })
  }

  function handleCloseExitModal() {
    setExitModalVisible(false)
  }

  function handleRetryExitFee() {
    exitFeeQuery.refetch()
  }

  function handleRetryExpiryCheck() {
    tipHeightQuery.refetch()
  }

  function renderHeaderRight() {
    return (
      <SSIconButton
        style={[
          HEADER_CHROME_HIT_BOX,
          { marginRight: -HEADER_CHROME_EDGE_NUDGE }
        ]}
        onPress={() =>
          router.navigate({
            params: { id },
            pathname: '/signer/ark/account/[id]/settings'
          })
        }
      >
        <SSIconTriangle
          height={HEADER_CHROME_SETTINGS_ICON_SIZE}
          width={HEADER_CHROME_SETTINGS_ICON_SIZE}
          color={HEADER_ICON_STROKE}
          strokeWidth={0.9}
        />
      </SSIconButton>
    )
  }

  function renderMovementItem({ item }: { item: ArkMovement }) {
    return (
      <SSArkMovementCard
        btcPrice={btcPrice}
        currencyUnit={currencyUnit}
        fiatCurrency={fiatCurrency}
        privacyMode={privacyMode}
        useZeroPadding={useZeroPadding}
        movement={item}
        onPress={() =>
          router.navigate(`/signer/ark/account/${id}/movement/${item.id}`)
        }
        label={labels[getArkMovementLabelRef(item)]?.label ?? ''}
      />
    )
  }

  function renderRefreshItem({ item }: { item: ArkMovement }) {
    return (
      <SSArkRefreshCard
        privacyMode={privacyMode}
        movement={item}
        onPress={() =>
          router.navigate(`/signer/ark/account/${id}/movement/${item.id}`)
        }
        label={labels[getArkMovementLabelRef(item)]?.label ?? ''}
      />
    )
  }

  function renderVtxoItem({ item }: { item: ArkVtxoListItem }) {
    if (item.type === 'header') {
      if (item.group === 'spendable') {
        return (
          <SSHStack justifyBetween style={styles.vtxoSectionHeaderRow}>
            <SSText color="muted" size="xs" uppercase>
              {t('ark.vtxo.spendable')} ({item.count})
            </SSText>
            <SSIconButton
              style={styles.vtxoSelectAllButton}
              onPress={handleToggleSelectAllVtxos}
            >
              <SSText
                size="xs"
                uppercase
                numberOfLines={1}
                style={styles.vtxoSelectAllText}
              >
                {allSpendableSelected
                  ? t('common.deselectAll')
                  : t('common.selectAll')}
              </SSText>
            </SSIconButton>
          </SSHStack>
        )
      }
      return (
        <SSText
          color="muted"
          size="xs"
          uppercase
          style={styles.vtxoSectionHeader}
        >
          {t('ark.vtxo.locked')} ({item.count})
        </SSText>
      )
    }
    return (
      <SSArkVtxoCard
        currencyUnit={currencyUnit}
        privacyMode={privacyMode}
        useZeroPadding={useZeroPadding}
        vtxo={item.vtxo}
        selected={selectedSpendableIds.includes(item.vtxo.id)}
        onToggle={item.vtxo.spendable ? handleToggleVtxo : undefined}
        onPress={handleOpenVtxo}
      />
    )
  }

  function renderRefreshControl(refreshing: boolean) {
    return (
      <RefreshControl
        refreshing={refreshing}
        onRefresh={syncAccount}
        tintColor={Colors.transparent}
        colors={[Colors.transparent]}
        progressBackgroundColor={Colors.transparent}
        progressViewOffset={REFRESH_PROGRESS_VIEW_OFFSET}
      />
    )
  }

  function renderListWithLoader(list: ReactNode, refreshing: boolean) {
    return (
      <View style={styles.sceneContainer}>
        {list}
        {refreshing && (
          <View style={styles.loaderOverlay} pointerEvents="none">
            <SSLoader size={SCENE_LOADER_SIZE} />
          </View>
        )}
      </View>
    )
  }

  function renderMovementList(
    data: ArkMovement[],
    emptyLabel: string,
    controls?: ReactNode,
    renderItem: ListRenderItem<ArkMovement> = renderMovementItem
  ) {
    const refreshing = syncMutation.isPending || movementsQuery.isFetching
    return renderListWithLoader(
      <>
        {controls}
        <FlashList
          data={data}
          keyExtractor={(item) => String(item.id)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={renderRefreshControl(refreshing)}
          renderItem={renderItem}
          ItemSeparatorComponent={renderSeparator}
          ListEmptyComponent={
            movementsQuery.isLoading ? null : (
              <SSVStack style={styles.emptyContainer}>
                <SSText color="muted">{getEmptyLabel(emptyLabel)}</SSText>
              </SSVStack>
            )
          }
        />
      </>,
      refreshing
    )
  }

  function renderTransactionsControls() {
    return (
      <SSHStack justifyBetween style={styles.movementControls}>
        <SSHStack>
          <SSIconButton onPress={syncAccount}>
            <SSIconRefresh height={16} width={19} />
          </SSIconButton>
          <SSIconButton onPress={handleToggleExpand}>
            {expand ? (
              <SSIconCollapse height={15} width={15} />
            ) : (
              <SSIconExpand height={15} width={16} />
            )}
          </SSIconButton>
        </SSHStack>
        <SSSortDirectionToggle
          onDirectionChanged={(direction) =>
            setTransactionsSortDirection(direction)
          }
        />
      </SSHStack>
    )
  }

  function renderRefreshesControls() {
    const nextExpiryHeight = getArkNextExpiryHeight(vtxos)
    return (
      <SSHStack justifyBetween style={styles.refreshesControls}>
        <SSIconButton onPress={syncAccount}>
          <SSIconRefresh height={16} width={19} />
        </SSIconButton>
        {nextExpiryHeight !== null && (
          <SSText color="muted" size="xs">
            {t('ark.refresh.nextExpiry', { height: nextExpiryHeight })}
          </SSText>
        )}
        <SSSortDirectionToggle
          onDirectionChanged={(direction) =>
            setRefreshesSortDirection(direction)
          }
        />
      </SSHStack>
    )
  }

  function renderVtxosControls() {
    return (
      <SSHStack justifyBetween style={styles.vtxosControls}>
        <SSIconButton onPress={syncAccount}>
          <SSIconRefresh height={16} width={19} />
        </SSIconButton>
        <SSIconButton onPress={handleToggleVtxosView}>
          {vtxosView === 'list' ? (
            <SSIconBubbles height={15} width={15} />
          ) : (
            <SSIconList height={15} width={15} />
          )}
        </SSIconButton>
      </SSHStack>
    )
  }

  function renderVtxosScene() {
    const refreshing = syncMutation.isPending || vtxosQuery.isFetching

    if (vtxosView === 'bubbles') {
      return renderListWithLoader(
        <>
          {renderVtxosControls()}
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={hasSelection && styles.aboveSelectionBar}
            refreshControl={renderRefreshControl(refreshing)}
          >
            <SSPackedBubbleChart
              data={arkVtxosToBubbleData(
                vtxos,
                selectedSpendableIds,
                privacyMode
              )}
              emptyText={getEmptyLabel(t('ark.vtxo.empty'))}
              width={width}
              height={width * 0.8}
              onPress={handleVtxoBubblePress}
            />
          </ScrollView>
        </>,
        refreshing
      )
    }

    return renderListWithLoader(
      <>
        {renderVtxosControls()}
        <FlashList
          data={vtxoItems}
          keyExtractor={(item) => item.key}
          getItemType={(item) => item.type}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.listContent,
            hasSelection && styles.aboveSelectionBar
          ]}
          refreshControl={renderRefreshControl(refreshing)}
          renderItem={renderVtxoItem}
          ListEmptyComponent={
            vtxosQuery.isLoading ? null : (
              <SSVStack style={styles.emptyContainer}>
                <SSText color="muted">
                  {getEmptyLabel(t('ark.vtxo.empty'))}
                </SSText>
              </SSVStack>
            )
          }
        />
      </>,
      refreshing
    )
  }

  function renderScene({ route }: SceneRendererProps & { route: ArkTabRoute }) {
    if (route.key === 'vtxos') {
      return renderVtxosScene()
    }

    if (route.key === 'addresses') {
      const refreshing = syncMutation.isPending || addressesResult.isLoading
      return renderListWithLoader(
        <SSArkAddressesView
          privacyMode={privacyMode}
          addresses={addresses}
          labels={labels}
          expand={expand}
          onToggleExpand={handleToggleExpand}
          onRefresh={syncAccount}
          onPressAddress={handleEditAddressLabel}
          emptyComponent={
            addressesResult.isLoading ? null : (
              <SSVStack style={styles.emptyContainer}>
                {addressesResult.error ? (
                  <SSText style={{ color: Colors.warning }}>
                    {t('ark.error.addressList')}
                  </SSText>
                ) : (
                  <SSText color="muted">
                    {getEmptyLabel(t('ark.address.empty'))}
                  </SSText>
                )}
              </SSVStack>
            )
          }
        />,
        refreshing
      )
    }

    if (route.key === 'refreshes') {
      return renderMovementList(
        sortArkMovements(refreshes, refreshesSortDirection),
        t('ark.refresh.empty'),
        renderRefreshesControls(),
        renderRefreshItem
      )
    }

    return renderMovementList(
      sortArkMovements(transactions, transactionsSortDirection),
      t('ark.movement.empty'),
      renderTransactionsControls()
    )
  }

  function renderTabBar() {
    if (expand) {
      return null
    }
    return (
      <SSHStack gap="none" style={styles.tabBar}>
        {tabConfig.map((tab, index) => (
          <SSActionButton
            key={tab.key}
            style={styles.tab}
            onPress={() => handleTabChange(index)}
          >
            <SSVStack gap="none">
              <SSText center size="lg">
                {tab.count}
              </SSText>
              <SSText center color="muted" style={styles.tabLabel}>
                {tab.label}
              </SSText>
              {tabIndex === index && <View style={styles.tabIndicator} />}
            </SSVStack>
          </SSActionButton>
        ))}
      </SSHStack>
    )
  }

  return (
    <SSMainLayout style={styles.layout}>
      <Stack.Screen
        options={{
          headerRight: renderHeaderRight,
          headerTitle: () => (
            <SSText uppercase>
              {account?.name ?? t('navigation.item.ark')}
            </SSText>
          )
        }}
      />
      {!expand && (
        <SSVStack itemsCenter gap="none" style={styles.header}>
          <SSVStack style={styles.balanceContainer} gap="xs">
            <SSText color="muted" size="xs" uppercase>
              {t('ark.balance.title')}
            </SSText>
            <SSHStack gap="xs" style={{ alignItems: 'baseline' }}>
              <SSAmountDisplay
                privacyMode={privacyMode}
                amount={total}
                decimals={0}
                useZeroPadding={useZeroPadding}
                currency={currencyUnit}
                textSize={totalSize}
                weight="ultralight"
                letterSpacing={Typography.amountLetterSpacing.header}
                unitSize="xl"
              />
            </SSHStack>
            {btcPrice > 0 && (
              <SSHStack gap="xs" style={{ alignItems: 'baseline' }}>
                <SSText color="muted">
                  {privacyMode
                    ? PRIVACY_MASK
                    : formatFiatPrice(total, btcPrice)}
                </SSText>
                <SSText size="xs" style={{ color: Colors.gray[500] }}>
                  {fiatCurrency}
                </SSText>
              </SSHStack>
            )}
            {boardingSats > 0 && (
              <SSArkBoardingBanner
                amountSats={boardingSats}
                privacyMode={privacyMode}
                requiredConfirmations={requiredBoardConfirmations}
                onPress={handleOpenBoard}
              />
            )}
            {breakdown.showBreakdown && (
              <SSArkBalanceBreakdown
                rows={breakdown.rows}
                privacyMode={privacyMode}
              />
            )}
            {hasOnchainCoins && (
              <SSArkOnchainWalletNotice conflict={autoBoard.conflict} />
            )}
            {autoBoard.status === 'failed' && (
              <SSText
                size="xs"
                center
                style={{ color: Colors.warning }}
                onPress={autoBoard.retry}
              >
                {t('ark.autoBoard.failed')}
              </SSText>
            )}
            <SSArkRecoveryNotice
              isPending={recovery.isPending}
              issue={recovery.issue}
              onDismissIssue={recovery.dismissIssue}
            />
            {isLoading && (
              <SSText color="muted" size="xs">
                {t('common.loading')}
              </SSText>
            )}
            {!!loadError && !isLoading && (
              <SSText
                style={{ color: Colors.warning }}
                size="xs"
                center
                onPress={syncAccount}
              >
                {getArkWalletLoadRetryMessage(loadError)}
              </SSText>
            )}
          </SSVStack>
          <View style={styles.actionRow}>
            <SSButtonActionsGroup
              context="ark"
              nfcAvailable={contentHandler.nfcAvailable}
              onSend={contentHandler.handleSend}
              onPaste={contentHandler.handlePaste}
              onCamera={contentHandler.handleCamera}
              onNFC={contentHandler.handleNFC}
              onReceive={contentHandler.handleReceive}
            />
            {(activeSwapCount > 0 || exitStatus) && (
              <SSVStack gap="none" itemsCenter style={styles.statusLinks}>
                {activeSwapCount > 0 && (
                  <ArkAccountStatusLink
                    label={t('ark.swap.summary.active', {
                      count: activeSwapCount
                    })}
                    onPress={handleSwap}
                  />
                )}
                {exitStatus && (
                  <ArkAccountStatusLink
                    label={t(exitStatus.labelKey, { count: exitStatus.count })}
                    ready={exitStatus.ready}
                    onPress={handleExits}
                  />
                )}
              </SSVStack>
            )}
          </View>
        </SSVStack>
      )}
      <TabView
        swipeEnabled={false}
        navigationState={{ index: tabIndex, routes }}
        renderScene={renderScene}
        renderTabBar={renderTabBar}
        onIndexChange={handleTabChange}
        initialLayout={{ width }}
        style={styles.tabView}
      />
      <SSSelectionActionBar
        visible={tabIndex === VTXOS_TAB_INDEX && hasSelection}
        summary={t('ark.vtxo.selectedCount', {
          count: selectedSpendableIds.length
        })}
        actions={[
          {
            icon: (
              <SSIconArrowsClockwise
                width={SELECTION_ICON_SIZE}
                height={SELECTION_ICON_SIZE}
                stroke={Colors.white}
              />
            ),
            label: t('ark.refresh.action'),
            onPress: handleRefreshSelected
          },
          {
            icon: (
              <SSIconOffboardCircle
                width={SELECTION_ICON_SIZE}
                height={SELECTION_ICON_SIZE}
                stroke={Colors.white}
              />
            ),
            label: t('ark.offboard.title'),
            onPress: handleOffboardSelected
          },
          {
            destructive: true,
            icon: (
              <SSIconSignOut
                width={SELECTION_ICON_SIZE}
                height={SELECTION_ICON_SIZE}
                stroke={Colors.error}
              />
            ),
            label: t('ark.exit.action'),
            onPress: handleEmergencyExitSelected
          }
        ]}
        onClear={handleClearSelection}
      />
      <SSCameraModal
        visible={contentHandler.cameraModalVisible}
        onClose={contentHandler.closeCameraModal}
        onContentScanned={contentHandler.handleContentScanned}
        context="ark"
        title={t('ark.send.scanTitle')}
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
        context="ark"
      />
      <SSModal
        visible={refreshModalVisible}
        onClose={() => setRefreshModalVisible(false)}
        label={t('common.cancel')}
        closeButtonVariant="ghost"
        fullOpacity
      >
        <SSVStack gap="lg" style={styles.modalContent}>
          <SSVStack gap="sm" itemsCenter>
            <SSText center uppercase size="md" weight="medium">
              {t('ark.refresh.confirmTitle')}
            </SSText>
            <SSText center color="muted">
              {t('ark.refresh.confirmDescription', {
                count: selectedSpendableIds.length
              })}
            </SSText>
            {refreshFeeQuery.isLoading && (
              <SSText color="muted" size="sm">
                {t('common.loading')}
              </SSText>
            )}
            {refreshFeeQuery.data ? (
              <SSText color="muted" size="sm">
                {t('ark.refresh.feeLabel', {
                  amount: formatNumber(refreshFeeQuery.data.feeSats),
                  unit: t('bitcoin.sats')
                })}
              </SSText>
            ) : null}
            {refreshFeeQuery.error ? (
              <SSText
                size="sm"
                style={{ color: Colors.warning }}
                onPress={() => refreshFeeQuery.refetch()}
              >
                {t('ark.refresh.feeUnavailable')}
              </SSText>
            ) : null}
          </SSVStack>
          <SSButton
            label={t('ark.refresh.action')}
            variant="secondary"
            loading={refreshMutation.isPending}
            disabled={refreshMutation.isPending || refreshFeeQuery.isLoading}
            onPress={handleConfirmRefresh}
          />
        </SSVStack>
      </SSModal>
      <SSArkExitConfirmModal
        visible={exitModalVisible}
        title={t('ark.exit.confirmTitle', {
          count: selectedSpendableIds.length
        })}
        estimate={exitFeeQuery.data}
        funding={exitFunding}
        estimateLoading={exitFeeQuery.isLoading}
        estimateFailed={Boolean(exitFeeQuery.error)}
        nearExpiryCount={nearExpiryCount}
        expiryCheckLoading={tipHeightQuery.isLoading}
        privacyMode={privacyMode}
        confirming={exitMutation.isPending}
        onConfirm={handleConfirmEmergencyExit}
        onClose={handleCloseExitModal}
        onRetryEstimate={handleRetryExitFee}
        onRetryExpiryCheck={handleRetryExpiryCheck}
      />
    </SSMainLayout>
  )
}

type ArkAccountStatusLinkProps = {
  label: string
  ready?: boolean
  onPress: () => void
}

function ArkAccountStatusLink({
  label,
  ready = false,
  onPress
}: ArkAccountStatusLinkProps) {
  const color = ready ? Colors.warning : Colors.gray[300]
  return (
    <SSPressable onPress={onPress} style={styles.statusLink}>
      <SSHStack gap="xs">
        <SSText size="xs" uppercase style={{ color }}>
          {label}
        </SSText>
        <SSIconChevronRight
          height={STATUS_CHEVRON_SIZE}
          width={STATUS_CHEVRON_SIZE}
          stroke={color}
        />
      </SSHStack>
    </SSPressable>
  )
}

function renderSeparator() {
  return <View style={styles.separator} />
}

const styles = StyleSheet.create({
  aboveSelectionBar: {
    paddingBottom: SELECTION_BAR_CLEARANCE
  },
  actionRow: {
    marginBottom: 8,
    paddingVertical: 12,
    width: '100%'
  },
  balanceContainer: {
    alignItems: 'center',
    alignSelf: 'stretch',
    paddingBottom: 12,
    paddingTop: 24
  },
  emptyContainer: {
    alignItems: 'center',
    paddingTop: 32
  },
  header: {
    paddingHorizontal: CONTENT_PADDING_HORIZONTAL
  },
  layout: {
    paddingHorizontal: 0
  },
  listContent: {
    paddingHorizontal: CONTENT_PADDING_HORIZONTAL
  },
  loaderOverlay: {
    alignItems: 'center',
    backgroundColor: Colors.transparent,
    inset: 0,
    justifyContent: 'flex-start',
    paddingTop: 16,
    position: 'absolute'
  },
  modalContent: {
    paddingVertical: 8,
    width: '100%'
  },
  movementControls: {
    paddingHorizontal: CONTENT_PADDING_HORIZONTAL,
    paddingVertical: 16
  },
  refreshesControls: {
    paddingHorizontal: CONTENT_PADDING_HORIZONTAL,
    paddingVertical: 16
  },
  sceneContainer: {
    flex: 1
  },
  separator: {
    backgroundColor: Colors.gray[800],
    height: StyleSheet.hairlineWidth
  },
  statusLink: {
    paddingVertical: 6
  },
  statusLinks: {
    marginTop: 8
  },
  tab: {
    width: TAB_WIDTH
  },
  tabBar: {
    paddingHorizontal: CONTENT_PADDING_HORIZONTAL,
    paddingVertical: 8
  },
  tabIndicator: {
    alignSelf: 'center',
    backgroundColor: Colors.white,
    bottom: -12,
    height: 2,
    position: 'absolute',
    width: '100%'
  },
  tabLabel: {
    lineHeight: 12
  },
  tabView: {
    flex: 1
  },
  vtxoSectionHeader: {
    paddingBottom: 4,
    paddingTop: 16
  },
  vtxoSectionHeaderRow: {
    alignItems: 'center',
    paddingBottom: 4,
    paddingTop: 16
  },
  vtxoSelectAllButton: {
    flexShrink: 0
  },
  vtxoSelectAllText: {
    color: Colors.gray[75],
    textDecorationLine: 'underline'
  },
  vtxosControls: {
    paddingHorizontal: CONTENT_PADDING_HORIZONTAL,
    paddingVertical: 16
  }
})
