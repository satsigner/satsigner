import * as Clipboard from 'expo-clipboard'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useEffect, useEffectEvent, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { toast } from 'sonner-native'

import SSButton from '@/components/SSButton'
import SSCameraModal from '@/components/SSCameraModal'
import SSEcashLightningTabs from '@/components/SSEcashLightningTabs'
import SSEcashMintSelector from '@/components/SSEcashMintSelector'
import SSEcashTokenDetails from '@/components/SSEcashTokenDetails'
import SSShareableQR from '@/components/SSShareableQR'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { MILLISATS_PER_SAT } from '@/constants/btc'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useEcashReceive } from '@/hooks/useEcashReceive'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import { error, success, warning } from '@/styles/colors'
import { assertNever } from '@/utils/assertNever'
import type { DetectedContent } from '@/utils/contentDetector'
import { cleanDecimalInput } from '@/utils/decimalInput'
import type { MintInvoiceStatus } from '@/utils/ecashMintQuote'
import { fiatToSats, satsToFiat } from '@/utils/fiat'
import { formatNumber } from '@/utils/format'
import { getLNURLType } from '@/utils/lnurl'

function getStatusColor(status: MintInvoiceStatus) {
  switch (status) {
    case 'waiting': {
      return warning
    }
    case 'received': {
      return success
    }
    case 'expired':
    case 'failed': {
      return error
    }
    default: {
      return assertNever(status)
    }
  }
}

function getStatusText(status: MintInvoiceStatus) {
  switch (status) {
    case 'waiting': {
      return t('ecash.quote.pending')
    }
    case 'received': {
      return t('ecash.quote.paid')
    }
    case 'expired': {
      return t('ecash.quote.expired')
    }
    case 'failed': {
      return t('ecash.quote.failed')
    }
    default: {
      return assertNever(status)
    }
  }
}

function isLnurlWithdraw(input: string) {
  const { isLNURL, type } = getLNURLType(input)
  return isLNURL && type === 'withdraw'
}

export default function EcashReceivePage() {
  const { token: tokenParam, lnurl: lnurlParam } = useLocalSearchParams<{
    token?: string
    lnurl?: string
  }>()
  const [activeTab, setActiveTab] = useState<'ecash' | 'lightning'>('ecash')
  const [amountMode, setAmountMode] = useState<'sats' | 'fiat'>('sats')
  const [localFiatAmount, setLocalFiatAmount] = useState('')
  const [cameraModalVisible, setCameraModalVisible] = useState(false)

  const {
    addTokenMint,
    amount,
    createInvoice,
    decodedToken,
    finishInvoice,
    handleLNURLWithdrawInput,
    handleTokenChange,
    isAddingMint,
    isCreatingQuote,
    invoiceStatus,
    isFetchingLNURL,
    isInvoiceFormLocked,
    isLNURLWithdrawMode,
    isRedeeming,
    isTokenMintConnected,
    lnurlWithdrawDetails,
    memo,
    mintQuote,
    mints,
    proofs,
    redeemToken,
    selectedMintForLightning,
    setAmount,
    setMemo,
    setSelectedMintForLightning,
    token,
    tokenMintUrl,
    tokenSpentStatus
  } = useEcashReceive()

  const showMintNotConnectedWarning = !!decodedToken && !isTokenMintConnected
  const showTokenAlreadyClaimedWarning =
    !!decodedToken && isTokenMintConnected && tokenSpentStatus === 'spent'
  const showTokenStatusCheckingNote =
    !!decodedToken && isTokenMintConnected && tokenSpentStatus === 'checking'

  const { btcPrice, fiatCurrency, fiatEnabled, privacyMode } =
    useDisplayPreferences()

  const applyTokenParam = useEffectEvent((tokenValue: string) => {
    handleTokenChange(tokenValue)
  })
  const applyLnurlParam = useEffectEvent((lnurlValue: string) => {
    handleLNURLWithdrawInput(lnurlValue)
  })

  useEffect(() => {
    if (tokenParam) {
      const tokenValue = Array.isArray(tokenParam) ? tokenParam[0] : tokenParam
      if (tokenValue) {
        setActiveTab('ecash')
        applyTokenParam(tokenValue)
      }
    } else if (lnurlParam) {
      const lnurlValue = Array.isArray(lnurlParam) ? lnurlParam[0] : lnurlParam
      if (lnurlValue) {
        setActiveTab('lightning')
        applyLnurlParam(lnurlValue)
      }
    }
  }, [tokenParam, lnurlParam])

  function handleFiatAmountChange(text: string) {
    const cleaned = cleanDecimalInput(text)
    setLocalFiatAmount(cleaned)
    const fiat = Number(cleaned)
    if (!Number.isNaN(fiat) && btcPrice && btcPrice > 0) {
      const sats = fiatToSats(fiat, btcPrice)
      setAmount(sats > 0 ? sats.toString() : '')
    }
  }

  function handleSwitchToFiat() {
    if (!btcPrice || btcPrice <= 0) {
      return
    }
    if (amount) {
      const fiat = satsToFiat(
        Number.parseInt(amount, 10),
        btcPrice,
        fiatEnabled
      )
      setLocalFiatAmount(fiat > 0 ? fiat.toFixed(2) : '')
    }
    setAmountMode('fiat')
  }

  function handleSwitchToSats() {
    setAmountMode('sats')
  }

  async function handlePasteToken() {
    try {
      const clipboardText = await Clipboard.getStringAsync()
      if (!clipboardText) {
        toast.error(t('ecash.error.noTextInClipboard'))
        return
      }
      if (activeTab === 'ecash') {
        handleTokenChange(clipboardText)
        toast.success(t('ecash.success.tokenPasted'))
      } else if (activeTab === 'lightning') {
        if (isLnurlWithdraw(clipboardText)) {
          handleLNURLWithdrawInput(clipboardText)
        } else {
          toast.error(t('ecash.error.invalidLnurlType'))
        }
      }
    } catch {
      toast.error(t('ecash.error.failedToPaste'))
    }
  }

  function handleContentScanned(content: DetectedContent) {
    setCameraModalVisible(false)

    if (activeTab === 'ecash') {
      const cleanData = content.cleaned.replace(/^cashu:/i, '')
      handleTokenChange(cleanData)
      toast.success(t('ecash.success.tokenScanned'))
    } else if (activeTab === 'lightning') {
      if (isLnurlWithdraw(content.cleaned)) {
        handleLNURLWithdrawInput(content.cleaned)
      } else {
        toast.error(t('ecash.error.invalidLnurlType'))
      }
    }
  }

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('ecash.receive.title')}</SSText>
          )
        }}
      />

      <SSScrollView>
        <SSVStack gap="lg" style={{ paddingBottom: 60 }}>
          <SSEcashLightningTabs
            activeTab={activeTab}
            ecashLabel={t('ecash.receive.ecashTab')}
            lightningLabel={t('ecash.receive.lightningTab')}
            onChange={setActiveTab}
          />
          {activeTab === 'ecash' && (
            <SSVStack gap="sm">
              <SSVStack gap="xs">
                <SSText color="muted" size="xs" uppercase>
                  {t('ecash.receive.token')}
                </SSText>
                <SSTextInput
                  value={token}
                  onChangeText={handleTokenChange}
                  placeholder="cashuAeyJ..."
                  multiline
                  numberOfLines={6}
                  style={styles.tokenInput}
                />
              </SSVStack>
              <SSHStack gap="sm">
                <SSButton
                  label={t('common.paste')}
                  onPress={handlePasteToken}
                  variant="subtle"
                  style={{ flex: 1 }}
                />
                <SSButton
                  label={t('common.scan')}
                  onPress={() => setCameraModalVisible(true)}
                  variant="subtle"
                  style={{ flex: 1 }}
                />
              </SSHStack>
              {decodedToken && (
                <SSEcashTokenDetails
                  decodedToken={decodedToken}
                  fiatCurrency={fiatCurrency}
                  privacyMode={privacyMode}
                  btcPrice={btcPrice}
                  fiatEnabled={fiatEnabled}
                  showMint
                  showProofs
                />
              )}
              {showMintNotConnectedWarning && (
                <SSVStack gap="sm">
                  <View style={styles.mintWarning}>
                    <SSText style={styles.mintWarningText}>
                      {t('ecash.warning.mintNotConnected', {
                        mint: tokenMintUrl
                      })}
                    </SSText>
                  </View>
                  <SSButton
                    label={t('ecash.receive.addMint')}
                    onPress={addTokenMint}
                    loading={isAddingMint}
                    variant="outline"
                  />
                </SSVStack>
              )}
              {showTokenAlreadyClaimedWarning && (
                <View style={styles.mintWarning}>
                  <SSText style={styles.mintWarningText}>
                    {t('ecash.warning.tokenAlreadyClaimed')}
                  </SSText>
                </View>
              )}
              {showTokenStatusCheckingNote && (
                <SSText color="muted" size="xs">
                  {t('ecash.warning.tokenStatusChecking')}
                </SSText>
              )}
              <SSButton
                label={t('ecash.receive.redeemToken')}
                onPress={redeemToken}
                loading={isRedeeming}
                disabled={
                  showMintNotConnectedWarning ||
                  showTokenAlreadyClaimedWarning ||
                  showTokenStatusCheckingNote
                }
                variant="secondary"
              />
            </SSVStack>
          )}
          {activeTab === 'lightning' && (
            <SSVStack gap="md">
              <SSEcashMintSelector
                disabled={isInvoiceFormLocked}
                hasAutoOption={false}
                mints={mints}
                selectedMint={selectedMintForLightning}
                onSelect={setSelectedMintForLightning}
                privacyMode={privacyMode}
                proofs={proofs}
              />
              {isLNURLWithdrawMode && lnurlWithdrawDetails && (
                <SSVStack gap="xs" style={styles.lnurlDetails}>
                  <SSText color="muted" size="xs" uppercase>
                    {t('ecash.receive.lnurlWithdrawDetails')}
                  </SSText>
                  <SSVStack gap="xs">
                    <SSHStack gap="xs" style={styles.detailRow}>
                      <SSText color="muted" size="sm">
                        {t('ecash.receive.amountRange')}:
                      </SSText>
                      <SSText size="sm">
                        {privacyMode
                          ? `•••• - •••• ${t('bitcoin.sats')}`
                          : `${formatNumber(
                              Math.ceil(
                                lnurlWithdrawDetails.minWithdrawable /
                                  MILLISATS_PER_SAT
                              )
                            )} - ${formatNumber(
                              Math.floor(
                                lnurlWithdrawDetails.maxWithdrawable /
                                  MILLISATS_PER_SAT
                              )
                            )} ${t('bitcoin.sats')}`}
                      </SSText>
                    </SSHStack>
                  </SSVStack>
                </SSVStack>
              )}
              <SSVStack gap="xs">
                <SSText color="muted" size="xs" uppercase>
                  {t('ecash.receive.amount')} (
                  {amountMode === 'sats' ? t('bitcoin.sats') : fiatCurrency})
                </SSText>
                {amountMode === 'sats' ? (
                  <SSTextInput
                    value={
                      amount
                        ? formatNumber(Number.parseInt(amount, 10)).toString()
                        : ''
                    }
                    onChangeText={(text) =>
                      setAmount(text.replaceAll(/[^0-9]/g, ''))
                    }
                    placeholder="0"
                    keyboardType="numeric"
                    editable={!isFetchingLNURL && !isInvoiceFormLocked}
                  />
                ) : (
                  <SSTextInput
                    value={localFiatAmount}
                    onChangeText={handleFiatAmountChange}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    editable={!isFetchingLNURL && !isInvoiceFormLocked}
                  />
                )}
                {amountMode === 'sats' ? (
                  <SSText
                    color="muted"
                    size="xs"
                    onPress={
                      btcPrice && btcPrice > 0 && !privacyMode
                        ? handleSwitchToFiat
                        : undefined
                    }
                    style={
                      btcPrice && btcPrice > 0 && !privacyMode
                        ? styles.switchableAmount
                        : undefined
                    }
                  >
                    ≈{' '}
                    {privacyMode
                      ? `•••• ${fiatCurrency}`
                      : amount
                        ? `${formatNumber(satsToFiat(Number.parseInt(amount, 10), btcPrice, fiatEnabled), 2)} ${fiatCurrency}`
                        : `0 ${fiatCurrency}`}
                  </SSText>
                ) : (
                  <SSText
                    color="muted"
                    size="xs"
                    onPress={privacyMode ? undefined : handleSwitchToSats}
                    style={privacyMode ? undefined : styles.switchableAmount}
                  >
                    {privacyMode
                      ? `•••• ${t('bitcoin.sats')}`
                      : amount
                        ? `${formatNumber(Number.parseInt(amount, 10))} ${t('bitcoin.sats')}`
                        : `0 ${t('bitcoin.sats')}`}
                  </SSText>
                )}
                {isLNURLWithdrawMode &&
                  lnurlWithdrawDetails &&
                  amount &&
                  !Number.isNaN(Number(amount)) && (
                    <SSText color="muted" size="xs">
                      {Number(amount) * MILLISATS_PER_SAT <
                      lnurlWithdrawDetails.minWithdrawable
                        ? t('ecash.error.amountTooLow')
                        : Number(amount) * MILLISATS_PER_SAT >
                            lnurlWithdrawDetails.maxWithdrawable
                          ? t('ecash.error.amountTooHigh')
                          : ''}
                    </SSText>
                  )}
              </SSVStack>
              <SSVStack gap="xs">
                <SSText color="muted" size="xs" uppercase>
                  {t('ecash.receive.memo')}
                </SSText>
                <SSTextInput
                  value={memo}
                  onChangeText={setMemo}
                  editable={!isInvoiceFormLocked}
                  placeholder={
                    lnurlWithdrawDetails?.defaultDescription ||
                    t('ecash.receive.memoPlaceholder')
                  }
                />
              </SSVStack>
              {!mintQuote ? (
                <SSVStack gap="sm">
                  <SSHStack gap="sm">
                    <SSButton
                      label={t('common.paste')}
                      onPress={handlePasteToken}
                      variant="subtle"
                      style={{ flex: 1 }}
                    />
                    <SSButton
                      label={t('common.scan')}
                      onPress={() => setCameraModalVisible(true)}
                      variant="subtle"
                      style={{ flex: 1 }}
                    />
                  </SSHStack>
                  <SSButton
                    label={
                      isLNURLWithdrawMode
                        ? t('ecash.receive.withdraw')
                        : t('ecash.receive.createInvoice')
                    }
                    onPress={createInvoice}
                    loading={isCreatingQuote || isFetchingLNURL}
                    variant="secondary"
                    disabled={
                      !amount ||
                      isFetchingLNURL ||
                      (isLNURLWithdrawMode &&
                        lnurlWithdrawDetails !== null &&
                        (Number(amount) * MILLISATS_PER_SAT <
                          lnurlWithdrawDetails.minWithdrawable ||
                          Number(amount) * MILLISATS_PER_SAT >
                            lnurlWithdrawDetails.maxWithdrawable))
                    }
                  />
                </SSVStack>
              ) : (
                <SSVStack gap="md">
                  {!isLNURLWithdrawMode && invoiceStatus === 'waiting' && (
                    <SSShareableQR
                      value={mintQuote.request}
                      size={300}
                      containerStyle={styles.qrContainer}
                    >
                      <SSButton
                        label={t('common.copy')}
                        onPress={async () => {
                          try {
                            await Clipboard.setStringAsync(mintQuote.request)
                            toast.success(t('common.copiedToClipboard'))
                          } catch {
                            toast.error(t('ecash.error.failedToCopy'))
                          }
                        }}
                        variant="outline"
                      />
                    </SSShareableQR>
                  )}
                  <SSVStack gap="none">
                    <SSText style={{ color: getStatusColor(invoiceStatus) }}>
                      {getStatusText(invoiceStatus)}
                    </SSText>
                    {invoiceStatus === 'waiting' && (
                      <SSText color="muted" size="xs">
                        {t('ecash.receive.polling')}
                      </SSText>
                    )}
                    {isLNURLWithdrawMode && invoiceStatus === 'waiting' && (
                      <SSText color="muted" size="sm">
                        {t('ecash.receive.withdrawPending')}
                      </SSText>
                    )}
                  </SSVStack>
                  {invoiceStatus === 'received' && (
                    <SSButton
                      label={t('common.backToAccountHome')}
                      onPress={finishInvoice}
                      variant="secondary"
                    />
                  )}
                  {(invoiceStatus === 'expired' ||
                    invoiceStatus === 'failed') && (
                    <SSButton
                      label={t('common.retry')}
                      onPress={createInvoice}
                      loading={isCreatingQuote}
                      variant="secondary"
                    />
                  )}
                </SSVStack>
              )}
            </SSVStack>
          )}
        </SSVStack>
      </SSScrollView>
      <SSCameraModal
        visible={cameraModalVisible}
        onClose={() => setCameraModalVisible(false)}
        onContentScanned={handleContentScanned}
        context="ecash"
        title={t('ecash.scan.title')}
      />
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  detailRow: {
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    justifyContent: 'space-between'
  },
  lnurlDetails: {
    backgroundColor: Colors.gray[900],
    borderRadius: 4,
    padding: 12
  },
  mintWarning: {
    borderColor: Colors.warning,
    borderRadius: 5,
    borderWidth: 1,
    padding: 10
  },
  mintWarningText: {
    color: Colors.warning
  },
  qrContainer: {
    alignItems: 'center',
    paddingVertical: 20
  },
  switchableAmount: {
    textDecorationLine: 'underline'
  },
  tokenInput: {
    fontFamily: Typography.geistMonoRegular,
    fontSize: 14,
    height: 'auto',
    minHeight: 100,
    padding: 10,
    textAlignVertical: 'top'
  }
})
