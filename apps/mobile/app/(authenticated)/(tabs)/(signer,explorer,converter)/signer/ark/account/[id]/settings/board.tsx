import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { ViewInstance } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import SSIconChevronRight from '@/components/icons/SSIconChevronRight'
import SSAmountInput from '@/components/SSAmountInput'
import SSArkBoardTimeNotice from '@/components/SSArkBoardTimeNotice'
import SSArkOnchainWalletNotice from '@/components/SSArkOnchainWalletNotice'
import SSButton from '@/components/SSButton'
import SSLoader from '@/components/SSLoader'
import SSPairedTabs from '@/components/SSPairedTabs'
import SSShareableQR from '@/components/SSShareableQR'
import SSShareButton from '@/components/SSShareButton'
import SSText from '@/components/SSText'
import SSWalletSourceRow from '@/components/SSWalletSourceRow'
import { DUST_LIMIT } from '@/constants/btc'
import { useArkAccount } from '@/hooks/useArkAccount'
import {
  useArkBoardMutation,
  useArkOnchainAddress,
  useArkOnchainBalance,
  useArkOnchainSpendInFlight,
  useArkPendingBoards,
  useArkServerInfo
} from '@/hooks/useArkBoard'
import { useArkBoardDeposit } from '@/hooks/useArkBoardDeposit'
import { useArkBoardFromAccount } from '@/hooks/useArkBoardFromAccount'
import {
  hasLiveBoardPayjoin,
  useArkBoardPayjoin
} from '@/hooks/useArkBoardPayjoin'
import { useArkFeeEstimate } from '@/hooks/useArkFeeEstimate'
import { useArkOnchainWalletConflict } from '@/hooks/useArkOnchainWalletConflict'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useNow } from '@/hooks/useNow'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useArkStore } from '@/store/ark'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { Colors, Sizes, Typography } from '@/styles'
import { getAccountKindLabel } from '@/utils/accountKindLabel'
import {
  formatArkBoardConfirmationsTime,
  validateBoardAmount
} from '@/utils/arkBoard'
import type { ArkBoardValidationReason } from '@/utils/arkBoard'
import {
  matchingUnbroadcastBoardTxid,
  pendingBoardRowStatus,
  txidFromSignedDraft
} from '@/utils/arkBoardDeposit'
import {
  getArkBoardSources,
  hasExternalSigners,
  resolveArkBoardSource
} from '@/utils/arkBoardSource'
import type { ArkBoardSource } from '@/utils/arkBoardSource'
import { setClipboard } from '@/utils/clipboard'
import { formatMaskedNumber, formatNumber, formatTxId } from '@/utils/format'
import { formatPayjoinExpiringLabel } from '@/utils/payjoinExpiry'

const DEPOSIT_QR_SIZE = 200
const PAYJOIN_LOADER_SIZE = 18
const CHEVRON_WIDTH = 6
const CHEVRON_HEIGHT = 12
const TX_ROW_HIT_SLOP = 8

type BoardTab = 'wallet' | 'address' | 'payjoin'

const VALIDATION_ERROR_KEYS: Record<ArkBoardValidationReason, string> = {
  belowMinimum: 'ark.board.error.belowMinimum',
  insufficientFunds: 'ark.board.error.insufficientFunds',
  invalidAmount: 'ark.board.error.invalidAmount'
}

function sourceTitle(source: ArkBoardSource): string {
  return source.kind === 'boardingWallet'
    ? t('ark.board.fromWallet.boardingWallet')
    : source.name
}

function sourceSubtitle(source: ArkBoardSource): string {
  if (source.kind === 'boardingWallet') {
    return t('ark.board.fromWallet.boardingWalletHint')
  }
  return getAccountKindLabel(source)
}

type BoardPayjoinNoticeProps = {
  children?: ReactNode
  color?: string
  onNewQr: () => void
  starting: boolean
  title: string
}

function BoardPayjoinNotice({
  children,
  color = Colors.white,
  onNewQr,
  starting,
  title
}: BoardPayjoinNoticeProps) {
  return (
    <SSVStack gap="sm" itemsCenter style={styles.qrContainer}>
      <SSText size="sm" center style={{ color }}>
        {title}
      </SSText>
      {children}
      <SSButton
        label={t('ark.board.payjoinNewQr')}
        loading={starting}
        onPress={onNewQr}
        variant="outline"
      />
    </SSVStack>
  )
}

type BoardPayjoinExpiryProps = {
  expiresAt?: number
}

// Mounts with its QR, so the clock starts at the time the QR appears.
function BoardPayjoinExpiry({ expiresAt }: BoardPayjoinExpiryProps) {
  const nowMs = useNow()
  const label = formatPayjoinExpiringLabel(expiresAt, nowMs)
  if (!label) {
    return null
  }
  return (
    <SSText color="muted" size="xs" center>
      {label}
    </SSText>
  )
}

type PendingBoardRowProps = {
  amountSats: number
  confirmationsTimeLabel?: string
  isWaitingBroadcast: boolean
  linkedAccountName?: string
  onOpenTx: (txid: string) => void
  onResumeBroadcast: () => void
  privacyMode: boolean
  txid: string
}

function PendingBoardRow({
  amountSats,
  confirmationsTimeLabel,
  isWaitingBroadcast,
  linkedAccountName,
  onOpenTx,
  onResumeBroadcast,
  privacyMode,
  txid
}: PendingBoardRowProps) {
  function handlePress() {
    onOpenTx(txid)
  }

  return (
    <SSVStack gap="xxs" style={styles.pendingRow}>
      <Pressable
        accessibilityRole="button"
        hitSlop={TX_ROW_HIT_SLOP}
        onPress={handlePress}
      >
        <SSVStack gap="xxs">
          <SSHStack justifyBetween style={styles.txRowHeader}>
            <SSText size="sm">
              {formatMaskedNumber(amountSats, privacyMode)} {t('bitcoin.sats')}
            </SSText>
            <SSHStack gap="xs" style={styles.txLinkRow}>
              <SSText color="muted" size="xs" style={styles.monospace}>
                {formatTxId(txid, 'wide')}
              </SSText>
              <SSIconChevronRight
                height={CHEVRON_HEIGHT}
                stroke={Colors.gray[400]}
                width={CHEVRON_WIDTH}
              />
            </SSHStack>
          </SSHStack>
          {isWaitingBroadcast && linkedAccountName ? (
            <SSText color="muted" size="xs">
              {t('ark.board.pendingWaitingBroadcast', {
                name: linkedAccountName
              })}
            </SSText>
          ) : confirmationsTimeLabel ? (
            <SSText size="xs" style={{ color: Colors.warning }}>
              {t('ark.board.pendingConfirmationsWithTime', {
                time: confirmationsTimeLabel
              })}
            </SSText>
          ) : null}
        </SSVStack>
      </Pressable>
      {isWaitingBroadcast && linkedAccountName && (
        <SSButton
          label={t('ark.board.broadcastFromLinked', {
            name: linkedAccountName
          })}
          onPress={onResumeBroadcast}
          variant="secondary"
        />
      )}
    </SSVStack>
  )
}

export default function ArkBoardPage() {
  const { btcPrice, fiatCurrency, fiatEnabled, privacyMode } =
    useDisplayPreferences()
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const account = useArkAccount(id)
  const autoBoardDisabled = useArkStore((state) =>
    state.autoBoardDisabledIds.includes(id)
  )
  const bitcoinAccounts = useAccountsStore((state) => state.accounts)

  const balanceQuery = useArkOnchainBalance(id)
  const addressQuery = useArkOnchainAddress(id)
  const pendingBoardsQuery = useArkPendingBoards(id)
  const serverInfoQuery = useArkServerInfo(id)
  const boardMutation = useArkBoardMutation(id)
  const onchainSpendInFlight = useArkOnchainSpendInFlight(id)
  const boardFromAccount = useArkBoardFromAccount(id)
  const { conflict } = useArkOnchainWalletConflict(id)
  const { linkedAccount, resumeLinkedBroadcast } = useArkBoardDeposit(account)
  const [tab, setTab] = useState<BoardTab>(() =>
    hasLiveBoardPayjoin(id) ? 'payjoin' : 'wallet'
  )
  const boardPayjoin = useArkBoardPayjoin(account, tab === 'payjoin')
  const [
    builderAccountId,
    builderBroadcasted,
    builderDrafts,
    builderSignedPsbtBase64,
    builderSignedTx
  ] = useTransactionBuilderStore(
    useShallow((state) => [
      state.accountId,
      state.broadcasted,
      state.drafts,
      state.signedPsbtBase64,
      state.signedTx
    ])
  )

  const [amountSats, setAmountSats] = useState(0)
  const [pickedSourceId, setPickedSourceId] = useState<string>()
  const qrRef = useRef<ViewInstance>(null)

  const confirmedSats = balanceQuery.data?.confirmedSats ?? 0
  const pendingSats = balanceQuery.data?.pendingSats ?? 0
  const minBoardAmountSats = serverInfoQuery.data?.minBoardAmountSats
  const confirmationsTimeLabel = formatArkBoardConfirmationsTime(
    serverInfoQuery.data?.requiredBoardConfirmations
  )
  const pendingBoards = pendingBoardsQuery.data ?? []
  const depositAddress = addressQuery.data
  const boardingWalletNextStep =
    autoBoardDisabled || conflict
      ? t('ark.board.boardingWalletNextStep')
      : t('ark.board.boardingWalletNextStepAuto')
  const activeTab =
    tab === 'payjoin' && !boardPayjoin.available ? 'address' : tab
  const savedLinkedDraft = linkedAccount
    ? builderDrafts[linkedAccount.id]
    : undefined
  const resumeTxid = matchingUnbroadcastBoardTxid({
    activeAccountId: builderAccountId,
    activeBroadcasted: builderBroadcasted,
    activeTxid: txidFromSignedDraft(builderSignedPsbtBase64, builderSignedTx),
    linkedAccountId: linkedAccount?.id,
    pendingTxids: pendingBoards.map((pendingBoard) => pendingBoard.txid),
    savedDraftTxid: txidFromSignedDraft(
      savedLinkedDraft?.signedPsbtBase64,
      savedLinkedDraft?.signedTx
    )
  })

  const minAmountSats = Math.max(DUST_LIMIT, minBoardAmountSats ?? 0)
  const sources = account
    ? getArkBoardSources({
        accounts: bitcoinAccounts,
        boardingWalletSats: confirmedSats,
        network: account.network
      })
    : []
  const selectedSource = resolveArkBoardSource(
    sources,
    pickedSourceId,
    minAmountSats
  )
  const availableSats = selectedSource?.availableSats ?? 0
  const canEnterAmount = availableSats >= minAmountSats
  const validation = validateBoardAmount({
    amountSats,
    availableSats,
    minBoardAmountSats
  })
  const fromBoardingWallet = selectedSource?.kind === 'boardingWallet'
  const fromAccount = selectedSource?.kind === 'account'
  const boardAll =
    fromBoardingWallet && validation.valid ? amountSats >= availableSats : false
  const showMainnetWarning = fromAccount && account?.network === 'bitcoin'
  const showExternalSignerWarning =
    selectedSource !== undefined && hasExternalSigners(selectedSource)

  const feeQuery = useArkFeeEstimate({
    accountId: id,
    enabled: validation.valid && activeTab === 'wallet',
    request: { amountSats, kind: 'board' }
  })
  const feeSats = feeQuery.data?.feeSats
  const busy = boardMutation.isPending || boardFromAccount.isPending
  const boardingWalletBusy = fromBoardingWallet && onchainSpendInFlight
  const canSubmit =
    !!selectedSource &&
    validation.valid &&
    !busy &&
    !boardingWalletBusy &&
    feeSats !== undefined

  async function handleCopyAddress() {
    if (!depositAddress) {
      return
    }
    const copied = await setClipboard(depositAddress)
    if (copied) {
      toast.success(t('common.copiedToClipboard'))
      return
    }
    toast.error(t('common.copyFailed'))
  }

  async function handleCopyPayjoinUri() {
    if (!boardPayjoin.payjoinUri) {
      return
    }
    const copied = await setClipboard(boardPayjoin.payjoinUri)
    if (copied) {
      toast.success(t('common.copiedToClipboard'))
      return
    }
    toast.error(t('common.copyFailed'))
  }

  function handleRestartPayjoin() {
    boardPayjoin.restart()
  }

  function handleOpenTxInExplorer(txid: string) {
    router.navigate({
      params: account ? { network: account.network, txid } : { txid },
      pathname: '/explorer/transaction/[txid]'
    })
  }

  function handleOpenPayjoinTx() {
    if (!boardPayjoin.txid) {
      return
    }
    handleOpenTxInExplorer(boardPayjoin.txid)
  }

  function handleCancel() {
    router.back()
  }

  function handleRetryBalance() {
    balanceQuery.refetch()
  }

  function handleRetryAddress() {
    addressQuery.refetch()
  }

  function handleRetryFee() {
    feeQuery.refetch()
  }

  function boardFromBoardingWallet() {
    boardMutation.mutate(
      { amountSats: boardAll ? undefined : amountSats },
      {
        onError: (error) => {
          toast.error(`${t('ark.board.error.generic')}: ${error.message}`)
        },
        onSuccess: () => {
          toast.success(t('ark.board.success'))
          router.dismissTo({
            params: { id },
            pathname: '/signer/ark/account/[id]'
          })
        }
      }
    )
  }

  function handleSubmit() {
    if (!selectedSource) {
      return
    }
    if (!validation.valid) {
      toast.error(t(VALIDATION_ERROR_KEYS[validation.reason]))
      return
    }
    if (selectedSource.kind === 'boardingWallet') {
      boardFromBoardingWallet()
      return
    }
    boardFromAccount.mutate(
      { amountSats, fundingAccountId: selectedSource.id },
      {
        onError: (error) => {
          toast.error(
            `${t('ark.board.fromWallet.error.prepare')}: ${error.message}`
          )
        }
      }
    )
  }

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerTitle: () => <SSText uppercase>{t('ark.board.title')}</SSText>
        }}
      />
      <SSScrollView showsVerticalScrollIndicator={false}>
        <SSVStack gap="lg" style={styles.container}>
          <SSPairedTabs<BoardTab>
            activeTab={activeTab}
            primary={{ key: 'wallet', label: t('ark.board.walletTab') }}
            secondary={{ key: 'address', label: t('ark.board.addressTab') }}
            tertiary={
              boardPayjoin.available
                ? { key: 'payjoin', label: t('ark.board.payjoinTab') }
                : undefined
            }
            onChange={setTab}
          />
          <SSArkOnchainWalletNotice conflict={conflict} />

          {activeTab === 'wallet' ? (
            <SSVStack gap="lg">
              <SSVStack gap="xs">
                <SSText color="muted" size="xs">
                  {t('ark.board.fromWallet.description')}
                </SSText>
                <SSArkBoardTimeNotice
                  confirmationsTimeLabel={confirmationsTimeLabel}
                />
              </SSVStack>

              <SSVStack gap="xs">
                <SSText color="muted" size="xs" uppercase>
                  {t('ark.board.fromWallet.source')}
                </SSText>
                {balanceQuery.error && !balanceQuery.isLoading && (
                  <SSText
                    size="xs"
                    style={{ color: Colors.warning }}
                    onPress={handleRetryBalance}
                  >
                    {t('ark.board.error.loadBalance')}
                  </SSText>
                )}
                {sources.length === 0 ? (
                  <SSText color="muted" size="xs">
                    {t('ark.board.fromWallet.empty')}
                  </SSText>
                ) : (
                  sources.map((source) => (
                    <SSWalletSourceRow
                      key={source.id}
                      id={source.id}
                      title={sourceTitle(source)}
                      subtitle={sourceSubtitle(source)}
                      availableSats={source.availableSats}
                      privacyMode={privacyMode}
                      selected={source.id === selectedSource?.id}
                      onSelect={setPickedSourceId}
                    />
                  ))
                )}
              </SSVStack>

              {selectedSource ? (
                <SSVStack gap="xs">
                  <SSText color="muted" size="xs" uppercase>
                    {t('ark.board.amount')}
                  </SSText>
                  {minBoardAmountSats !== undefined && (
                    <SSText color="muted" size="xs">
                      {t('ark.board.minAmount', {
                        amount: formatNumber(minAmountSats),
                        unit: t('bitcoin.sats')
                      })}
                    </SSText>
                  )}
                  {canEnterAmount ? (
                    <SSVStack gap="sm">
                      <SSAmountInput
                        btcPrice={btcPrice}
                        fiatCurrency={fiatCurrency}
                        fiatEnabled={fiatEnabled}
                        privacyMode={privacyMode}
                        min={minAmountSats}
                        max={availableSats}
                        value={amountSats}
                        onValueChange={setAmountSats}
                      />
                      {amountSats > 0 && !validation.valid && (
                        <SSText size="xs" style={{ color: Colors.warning }}>
                          {t(VALIDATION_ERROR_KEYS[validation.reason])}
                        </SSText>
                      )}
                      {validation.valid && (
                        <SSVStack gap="xxs">
                          <SSHStack justifyBetween>
                            <SSText color="muted" size="xs" uppercase>
                              {t('ark.board.fee')}
                            </SSText>
                            {feeSats !== undefined ? (
                              <SSText size="xs">
                                {formatNumber(feeSats)} {t('bitcoin.sats')}
                              </SSText>
                            ) : feeQuery.isPending ? (
                              <SSText color="muted" size="xs">
                                {t('ark.board.feeEstimating')}
                              </SSText>
                            ) : feeQuery.error ? (
                              <SSText
                                size="xs"
                                style={{ color: Colors.warning }}
                                onPress={handleRetryFee}
                              >
                                {t('ark.board.feeUnavailable')}
                              </SSText>
                            ) : null}
                          </SSHStack>
                          {fromAccount && (
                            <SSText color="muted" size="xs">
                              {t('ark.board.fromWallet.feeHint')}
                            </SSText>
                          )}
                        </SSVStack>
                      )}
                    </SSVStack>
                  ) : (
                    <SSText color="muted" size="xs">
                      {t('ark.board.error.insufficientFunds')}
                    </SSText>
                  )}
                </SSVStack>
              ) : null}

              {showMainnetWarning && (
                <SSText size="xs" style={{ color: Colors.warning }}>
                  {t('ark.board.fromWallet.mainnetWarning')}
                </SSText>
              )}
              {showExternalSignerWarning && (
                <SSText size="xs" style={{ color: Colors.warning }}>
                  {t('ark.board.fromWallet.externalSignerWarning')}
                </SSText>
              )}
            </SSVStack>
          ) : null}

          {activeTab === 'address' ? (
            <SSVStack gap="xs">
              <SSText color="muted" size="xs">
                {t('ark.board.depositDescription', {
                  nextStep: boardingWalletNextStep
                })}
              </SSText>
              <SSArkBoardTimeNotice
                confirmationsTimeLabel={confirmationsTimeLabel}
              />
              {pendingSats > 0 && (
                <SSText color="muted" size="xs">
                  {t('ark.board.balancePendingHint', {
                    amount: formatMaskedNumber(pendingSats, privacyMode),
                    unit: t('bitcoin.sats')
                  })}
                </SSText>
              )}
              {addressQuery.isLoading && (
                <SSText color="muted" size="sm">
                  {t('common.loading')}
                </SSText>
              )}
              {addressQuery.error && !addressQuery.isLoading && (
                <SSText
                  size="sm"
                  style={{ color: Colors.warning }}
                  onPress={handleRetryAddress}
                >
                  {t('ark.board.error.loadAddress')}
                </SSText>
              )}
              {depositAddress && (
                <SSShareableQR
                  qrRef={qrRef}
                  value={depositAddress}
                  size={DEPOSIT_QR_SIZE}
                  containerStyle={styles.qrContainer}
                  hideShareButton
                >
                  <View style={styles.addressBox}>
                    <SSText size="sm" style={styles.monospace}>
                      {depositAddress}
                    </SSText>
                  </View>
                  <SSHStack gap="sm" style={styles.copyShareRow}>
                    <SSButton
                      label={t('common.copy')}
                      onPress={handleCopyAddress}
                      style={styles.copyShareButton}
                      variant="outline"
                    />
                    <SSShareButton
                      qrRef={qrRef}
                      style={styles.copyShareButton}
                    />
                  </SSHStack>
                </SSShareableQR>
              )}
            </SSVStack>
          ) : null}

          {activeTab === 'payjoin' ? (
            <SSVStack gap="sm">
              <SSText color="muted" size="xs">
                {t(boardPayjoin.guidanceKeys.description, {
                  nextStep: boardingWalletNextStep
                })}
              </SSText>
              {minBoardAmountSats !== undefined &&
              !boardPayjoin.paysBoardAddress ? (
                <SSText color="muted" size="xs">
                  {t('ark.board.payjoinMinimumHint', {
                    amount: formatNumber(minAmountSats),
                    unit: t('bitcoin.sats')
                  })}
                </SSText>
              ) : null}
              <SSArkBoardTimeNotice
                confirmationsTimeLabel={confirmationsTimeLabel}
              />
              {pendingSats > 0 && (
                <SSText size="xs">
                  {t('ark.board.boardingWalletUnconfirmed', {
                    amount: formatMaskedNumber(pendingSats, privacyMode),
                    unit: t('bitcoin.sats')
                  })}
                </SSText>
              )}
              {confirmedSats > 0 && (
                <SSText size="xs">
                  {t('ark.board.boardingWalletConfirmed', {
                    amount: formatMaskedNumber(confirmedSats, privacyMode),
                    unit: t('bitcoin.sats')
                  })}
                </SSText>
              )}
              {boardPayjoin.error ? (
                <BoardPayjoinNotice
                  color={Colors.warning}
                  onNewQr={handleRestartPayjoin}
                  starting={boardPayjoin.starting}
                  title={t('ark.board.payjoinError')}
                >
                  <SSText color="muted" size="xs" center>
                    {boardPayjoin.error}
                  </SSText>
                  <SSText color="muted" size="xs" center>
                    {t('ark.board.payjoinErrorHint')}
                  </SSText>
                </BoardPayjoinNotice>
              ) : boardPayjoin.fellBack ? (
                <BoardPayjoinNotice
                  color={
                    boardPayjoin.paysBoardAddress ? Colors.warning : undefined
                  }
                  onNewQr={handleRestartPayjoin}
                  starting={boardPayjoin.starting}
                  title={t('ark.board.payjoinFallback')}
                >
                  <SSText color="muted" size="xs" center>
                    {t(boardPayjoin.guidanceKeys.fallback, {
                      nextStep: boardingWalletNextStep
                    })}
                  </SSText>
                </BoardPayjoinNotice>
              ) : boardPayjoin.undelivered ? (
                <BoardPayjoinNotice
                  color={Colors.warning}
                  onNewQr={handleRestartPayjoin}
                  starting={boardPayjoin.starting}
                  title={t('ark.board.payjoinUndelivered')}
                >
                  <SSText color="muted" size="xs" center>
                    {t(boardPayjoin.guidanceKeys.undelivered, {
                      nextStep: boardingWalletNextStep
                    })}
                  </SSText>
                </BoardPayjoinNotice>
              ) : boardPayjoin.completed ? (
                <BoardPayjoinNotice
                  onNewQr={handleRestartPayjoin}
                  starting={boardPayjoin.starting}
                  title={t('ark.board.payjoinWaitingBroadcast')}
                >
                  {boardPayjoin.txid ? (
                    <Pressable
                      accessibilityRole="button"
                      hitSlop={TX_ROW_HIT_SLOP}
                      onPress={handleOpenPayjoinTx}
                    >
                      <SSHStack gap="xs" style={styles.txLinkRow}>
                        <SSText
                          color="muted"
                          size="xs"
                          style={styles.monospace}
                        >
                          {formatTxId(boardPayjoin.txid, 'wide')}
                        </SSText>
                        <SSIconChevronRight
                          height={CHEVRON_HEIGHT}
                          stroke={Colors.gray[400]}
                          width={CHEVRON_WIDTH}
                        />
                      </SSHStack>
                    </Pressable>
                  ) : null}
                </BoardPayjoinNotice>
              ) : (
                <SSVStack gap="sm">
                  {boardPayjoin.payjoinUri && (
                    <SSShareableQR
                      containerStyle={styles.qrContainer}
                      ecl="L"
                      hideShareButton
                      size={DEPOSIT_QR_SIZE}
                      value={boardPayjoin.payjoinUri}
                    >
                      <SSHStack gap="sm" style={styles.copyShareRow}>
                        <SSButton
                          label={t('common.copy')}
                          onPress={handleCopyPayjoinUri}
                          style={styles.copyShareButton}
                          variant="outline"
                        />
                        <SSShareButton
                          content={boardPayjoin.payjoinUri}
                          style={styles.copyShareButton}
                        />
                      </SSHStack>
                    </SSShareableQR>
                  )}
                  {boardPayjoin.statusLabelKey && (
                    <SSHStack gap="sm" style={styles.statusRow}>
                      <SSLoader size={PAYJOIN_LOADER_SIZE} />
                      <SSText color="muted" size="sm" center>
                        {t(boardPayjoin.statusLabelKey)}
                      </SSText>
                    </SSHStack>
                  )}
                  {boardPayjoin.payjoinUri && (
                    <BoardPayjoinExpiry
                      key={boardPayjoin.expiresAt}
                      expiresAt={boardPayjoin.expiresAt}
                    />
                  )}
                </SSVStack>
              )}
            </SSVStack>
          ) : null}

          {pendingBoards.length > 0 && (
            <SSVStack gap="xs">
              <SSText color="muted" size="xs" uppercase>
                {t('ark.board.pendingTitle')}
              </SSText>
              {pendingBoards.map((pendingBoard) => {
                const rowStatus = pendingBoardRowStatus({
                  resumeTxid,
                  txid: pendingBoard.txid
                })
                const isWaitingBroadcast =
                  rowStatus === 'waiting_broadcast' && !!linkedAccount
                return (
                  <PendingBoardRow
                    key={pendingBoard.vtxoId}
                    amountSats={pendingBoard.amountSats}
                    confirmationsTimeLabel={confirmationsTimeLabel}
                    isWaitingBroadcast={isWaitingBroadcast}
                    linkedAccountName={linkedAccount?.name}
                    onOpenTx={handleOpenTxInExplorer}
                    onResumeBroadcast={resumeLinkedBroadcast}
                    privacyMode={privacyMode}
                    txid={pendingBoard.txid}
                  />
                )
              })}
            </SSVStack>
          )}

          <SSHStack gap="sm" style={styles.confirmRow}>
            <SSButton
              label={t('common.cancel')}
              onPress={handleCancel}
              variant="ghost"
              style={styles.actionButton}
              disabled={busy}
            />
            {activeTab === 'wallet' && selectedSource ? (
              <SSButton
                label={
                  fromAccount
                    ? t('ark.board.fromWallet.action')
                    : t('ark.board.action')
                }
                onPress={handleSubmit}
                loading={busy}
                disabled={!canSubmit}
                variant="secondary"
                style={styles.actionButton}
              />
            ) : null}
          </SSHStack>
        </SSVStack>
      </SSScrollView>
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  actionButton: {
    flex: 1
  },
  addressBox: {
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[800],
    borderRadius: Sizes.panel.borderRadius,
    borderWidth: Sizes.panel.borderWidth,
    padding: 12
  },
  confirmRow: {
    marginTop: 8
  },
  container: {
    paddingBottom: 60,
    paddingTop: 20
  },
  copyShareButton: {
    flex: 1
  },
  copyShareRow: {
    width: '100%'
  },
  monospace: {
    fontFamily: Typography.geistMonoRegular
  },
  pendingRow: {
    borderBottomColor: Colors.gray[800],
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8
  },
  qrContainer: {
    alignItems: 'center',
    paddingVertical: 12
  },
  statusRow: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  txLinkRow: {
    alignItems: 'center',
    width: 'auto'
  },
  txRowHeader: {
    alignItems: 'center'
  }
})
