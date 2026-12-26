import * as Clipboard from 'expo-clipboard'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { toast } from 'sonner-native'

import SSAmountInput from '@/components/SSAmountInput'
import SSArkBoardTimeNotice from '@/components/SSArkBoardTimeNotice'
import SSArkOnchainWalletNotice from '@/components/SSArkOnchainWalletNotice'
import SSArkWalletLoadError from '@/components/SSArkWalletLoadError'
import SSButton from '@/components/SSButton'
import SSPairedTabs from '@/components/SSPairedTabs'
import SSShareableQR from '@/components/SSShareableQR'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { DUST_LIMIT } from '@/constants/btc'
import { LIGHTNING_CHANNEL_THRESHOLD } from '@/constants/lightning'
import {
  useArkAutoBoard,
  useArkOnchainAddress,
  useArkPendingBoards,
  useArkServerInfo
} from '@/hooks/useArkBoard'
import {
  useArkAddress,
  useArkBolt11InvoiceMutation
} from '@/hooks/useArkReceive'
import { useArkWallet } from '@/hooks/useArkWallet'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useArkStore } from '@/store/ark'
import { Colors, Sizes, Typography } from '@/styles'
import { formatArkBoardConfirmationsTime } from '@/utils/arkBoard'
import { formatMaskedNumber, formatNumber, formatTxId } from '@/utils/format'

type ReceiveTab = 'ark' | 'lightning' | 'onchain'

async function copyToClipboard(value: string) {
  try {
    await Clipboard.setStringAsync(value)
    toast.success(t('common.copiedToClipboard'))
  } catch {
    toast.error(t('common.copyFailed'))
  }
}

function handleBoarded() {
  toast.success(t('ark.board.success'))
}

export default function ArkReceivePage() {
  const { btcPrice, fiatCurrency, fiatEnabled, privacyMode } =
    useDisplayPreferences()
  const { id } = useLocalSearchParams<{ id: string }>()
  const [activeTab, setActiveTab] = useState<ReceiveTab>('ark')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')

  const walletQuery = useArkWallet(id)
  const addressQuery = useArkAddress(id)
  const invoiceMutation = useArkBolt11InvoiceMutation(id)
  const onchainAddressQuery = useArkOnchainAddress(id)
  const pendingBoardsQuery = useArkPendingBoards(id)
  const serverInfoQuery = useArkServerInfo(id)
  const autoBoardSetting = useArkStore(
    (state) => !state.autoBoardDisabledIds.includes(id)
  )
  const autoBoard = useArkAutoBoard({
    accountId: id,
    enabled: autoBoardSetting && activeTab === 'onchain',
    onBoarded: handleBoarded
  })
  const autoBoardEnabled = autoBoardSetting && !autoBoard.conflict

  const pendingBoards = pendingBoardsQuery.data ?? []
  const confirmationsTimeLabel = formatArkBoardConfirmationsTime(
    serverInfoQuery.data?.requiredBoardConfirmations
  )

  const invoice = invoiceMutation.data
  const amountSats = Number(amount || 0)
  const canCreateInvoice = amountSats > 0 && !invoiceMutation.isPending

  function handleGenerateNewAddress() {
    addressQuery.refetch()
  }

  function handleCopyAddress() {
    const address = addressQuery.data
    if (!address) {
      return
    }
    copyToClipboard(address)
  }

  function handleCopyOnchainAddress() {
    const address = onchainAddressQuery.data
    if (!address) {
      return
    }
    copyToClipboard(address)
  }

  function handleCreateInvoice() {
    if (amountSats <= 0) {
      toast.error(t('ark.error.invalidAmount'))
      return
    }
    const trimmedDescription = description.trim()
    invoiceMutation.mutate(
      {
        amountSats,
        description: trimmedDescription || undefined
      },
      {
        onError: (error) => {
          const reason = error instanceof Error ? error.message : 'unknown'
          toast.error(`${t('ark.error.invoiceGeneration')}: ${reason}`)
        }
      }
    )
  }

  function handleRetryWallet() {
    walletQuery.refetch()
  }

  function handleResetInvoice() {
    invoiceMutation.reset()
    setDescription('')
  }

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerTitle: () => <SSText uppercase>{t('ark.receive.title')}</SSText>
        }}
      />
      <SSScrollView>
        <SSVStack gap="lg" style={styles.container}>
          <SSPairedTabs<ReceiveTab>
            activeTab={activeTab}
            primary={{ key: 'ark', label: t('ark.receive.arkTab') }}
            secondary={{
              key: 'lightning',
              label: t('ark.receive.lightningTab')
            }}
            tertiary={{
              key: 'onchain',
              label: t('ark.receive.onchainTab')
            }}
            onChange={setActiveTab}
          />
          <SSArkWalletLoadError
            error={walletQuery.error}
            onRetry={handleRetryWallet}
          />
          {activeTab === 'ark' && (
            <SSVStack gap="md">
              {addressQuery.isLoading && (
                <SSText color="muted" center>
                  {t('common.loading')}
                </SSText>
              )}
              {addressQuery.error && (
                <SSText style={{ color: Colors.warning }} center>
                  {t('ark.error.addressGeneration')}
                </SSText>
              )}
              {addressQuery.data && (
                <>
                  <SSShareableQR
                    value={addressQuery.data}
                    size={280}
                    containerStyle={styles.qrContainer}
                  >
                    <View style={styles.addressBox}>
                      <SSText size="sm" style={styles.monospace}>
                        {addressQuery.data}
                      </SSText>
                    </View>
                    <SSButton
                      label={t('common.copy')}
                      onPress={handleCopyAddress}
                      variant="outline"
                    />
                  </SSShareableQR>
                  <SSButton
                    label={t('ark.receive.generateNewAddress')}
                    onPress={handleGenerateNewAddress}
                    loading={addressQuery.isFetching}
                    variant="subtle"
                  />
                </>
              )}
            </SSVStack>
          )}
          {activeTab === 'lightning' && (
            <SSVStack gap="md">
              {!invoice && (
                <>
                  <SSVStack gap="xs">
                    <SSText color="muted" size="xs" uppercase>
                      {t('ark.receive.amount')} ({t('bitcoin.sats')})
                    </SSText>
                    <SSAmountInput
                      btcPrice={btcPrice}
                      fiatCurrency={fiatCurrency}
                      fiatEnabled={fiatEnabled}
                      privacyMode={privacyMode}
                      min={DUST_LIMIT}
                      max={LIGHTNING_CHANNEL_THRESHOLD}
                      value={Number(amount)}
                      onValueChange={(value) => setAmount(`${value}`)}
                    />
                  </SSVStack>
                  <SSVStack gap="xs">
                    <SSText color="muted" size="xs" uppercase>
                      {t('ark.receive.description')}
                    </SSText>
                    <SSTextInput
                      align="left"
                      value={description}
                      onChangeText={setDescription}
                      placeholder={t('ark.receive.descriptionPlaceholder')}
                    />
                  </SSVStack>
                  <SSButton
                    label={t('ark.receive.createInvoice')}
                    onPress={handleCreateInvoice}
                    loading={invoiceMutation.isPending}
                    variant="gradient"
                    gradientType="special"
                    disabled={!canCreateInvoice}
                  />
                </>
              )}
              {invoice && (
                <>
                  <SSShareableQR
                    value={invoice.invoice}
                    size={280}
                    containerStyle={styles.qrContainer}
                  >
                    <View style={styles.addressBox}>
                      <SSText size="sm" style={styles.monospace}>
                        {invoice.invoice}
                      </SSText>
                    </View>
                    <SSText color="muted" size="sm" center>
                      {formatNumber(invoice.amountSats)} {t('bitcoin.sats')}
                    </SSText>
                    <SSButton
                      label={t('common.copy')}
                      onPress={() => copyToClipboard(invoice.invoice)}
                      variant="outline"
                    />
                  </SSShareableQR>
                  <SSButton
                    label={t('ark.receive.newInvoice')}
                    onPress={handleResetInvoice}
                    variant="subtle"
                  />
                </>
              )}
            </SSVStack>
          )}
          {activeTab === 'onchain' && (
            <SSVStack gap="md">
              <SSVStack gap="xs">
                <SSText color="muted" size="xs">
                  {t(
                    autoBoardEnabled
                      ? 'ark.receive.onchain.description'
                      : 'ark.receive.onchain.descriptionAutoBoardOff'
                  )}
                </SSText>
                {autoBoardEnabled && (
                  <SSArkBoardTimeNotice
                    confirmationsTimeLabel={confirmationsTimeLabel}
                  />
                )}
                <SSArkOnchainWalletNotice conflict={autoBoard.conflict} />
              </SSVStack>
              {onchainAddressQuery.isLoading && (
                <SSText color="muted" center>
                  {t('common.loading')}
                </SSText>
              )}
              {onchainAddressQuery.error && !onchainAddressQuery.isLoading && (
                <SSText
                  style={{ color: Colors.warning }}
                  center
                  onPress={() => onchainAddressQuery.refetch()}
                >
                  {t('ark.board.error.loadAddress')}
                </SSText>
              )}
              {onchainAddressQuery.data && (
                <SSShareableQR
                  value={onchainAddressQuery.data}
                  size={280}
                  containerStyle={styles.qrContainer}
                >
                  <View style={styles.addressBox}>
                    <SSText size="sm" style={styles.monospace}>
                      {onchainAddressQuery.data}
                    </SSText>
                  </View>
                  <SSButton
                    label={t('common.copy')}
                    onPress={handleCopyOnchainAddress}
                    variant="outline"
                  />
                </SSShareableQR>
              )}
              {autoBoardEnabled && autoBoard.minAmountSats !== undefined && (
                <SSText color="muted" size="xs" center>
                  {t('ark.receive.onchain.minAmount', {
                    amount: formatNumber(autoBoard.minAmountSats),
                    unit: t('bitcoin.sats')
                  })}
                </SSText>
              )}
              {autoBoard.status === 'waitingForFunds' && (
                <SSText color="muted" size="sm" center>
                  {t('ark.receive.onchain.waitingForFunds')}
                </SSText>
              )}
              {autoBoard.status === 'waitingConfirmation' && (
                <SSText color="muted" size="sm" center>
                  {t('ark.receive.onchain.waitingConfirmation', {
                    amount: formatMaskedNumber(
                      autoBoard.pendingSats,
                      privacyMode
                    ),
                    unit: t('bitcoin.sats')
                  })}
                </SSText>
              )}
              {autoBoardEnabled && autoBoard.status === 'belowMinimum' && (
                <SSText size="sm" style={{ color: Colors.warning }} center>
                  {t('ark.receive.onchain.belowMinimum', {
                    amount: formatMaskedNumber(
                      autoBoard.confirmedSats,
                      privacyMode
                    ),
                    unit: t('bitcoin.sats')
                  })}
                </SSText>
              )}
              {((autoBoardEnabled && autoBoard.status === 'readyToBoard') ||
                autoBoard.status === 'boarding') && (
                <SSText color="muted" size="sm" center>
                  {t('ark.receive.onchain.boarding')}
                </SSText>
              )}
              {autoBoard.status === 'failed' && (
                <SSVStack gap="sm">
                  <SSText size="sm" style={{ color: Colors.warning }} center>
                    {t('ark.receive.onchain.failed')}
                  </SSText>
                  <SSButton
                    label={t('ark.receive.onchain.retry')}
                    onPress={autoBoard.retry}
                    variant="subtle"
                  />
                </SSVStack>
              )}
              {pendingBoards.length > 0 && (
                <SSVStack gap="xs">
                  <SSText color="muted" size="xs" uppercase>
                    {t('ark.board.pendingTitle')}
                  </SSText>
                  {confirmationsTimeLabel && (
                    <SSText size="xs" style={{ color: Colors.warning }}>
                      {t('ark.board.pendingConfirmationsWithTime', {
                        time: confirmationsTimeLabel
                      })}
                    </SSText>
                  )}
                  {pendingBoards.map((pendingBoard) => (
                    <SSHStack
                      key={pendingBoard.vtxoId}
                      justifyBetween
                      style={styles.pendingRow}
                    >
                      <SSText size="sm">
                        {formatMaskedNumber(
                          pendingBoard.amountSats,
                          privacyMode
                        )}{' '}
                        {t('bitcoin.sats')}
                      </SSText>
                      <SSText color="muted" size="xs" style={styles.monospace}>
                        {formatTxId(pendingBoard.txid, 'wide')}
                      </SSText>
                    </SSHStack>
                  ))}
                </SSVStack>
              )}
            </SSVStack>
          )}
        </SSVStack>
      </SSScrollView>
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  addressBox: {
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[800],
    borderRadius: Sizes.panel.borderRadius,
    borderWidth: Sizes.panel.borderWidth,
    padding: 12
  },
  container: {
    paddingBottom: 60,
    paddingTop: 20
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
    paddingVertical: 20
  }
})
