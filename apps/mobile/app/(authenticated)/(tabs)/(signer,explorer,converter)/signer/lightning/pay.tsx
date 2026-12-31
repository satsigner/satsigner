import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  TextInput,
  View
} from 'react-native'
import { toast } from 'sonner-native'

import SSAmountDisplay from '@/components/SSAmountDisplay'
import SSAmountInput from '@/components/SSAmountInput'
import SSBrantaLookupModal from '@/components/SSBrantaLookupModal'
import SSBrantaLookupNotice from '@/components/SSBrantaLookupNotice'
import SSBrantaPayee from '@/components/SSBrantaPayee'
import SSButton from '@/components/SSButton'
import SSCameraModal from '@/components/SSCameraModal'
import SSLNURLDetails from '@/components/SSLNURLDetails'
import SSNumberInput from '@/components/SSNumberInput'
import SSPairedTabs from '@/components/SSPairedTabs'
import SSPaymentDetails from '@/components/SSPaymentDetails'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { DUST_LIMIT, MILLISATS_PER_SAT } from '@/constants/btc'
import { LND_OPEN_CHANNEL_MAX_SAT_PER_VBYTE } from '@/constants/lightning'
import { useBrantaPayeeLookup } from '@/hooks/useBrantaPayeeLookup'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useFetchBitcoinPrice } from '@/hooks/useFetchBitcoinPrice'
import { useLND } from '@/hooks/useLND'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import { useStateMachine } from '@/hooks/useStateMachine'
import SSFormLayout from '@/layouts/SSFormLayout'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useZapFlowStore } from '@/store/zapFlow'
import { Colors, Typography } from '@/styles'
import type { BrantaDestination } from '@/types/models/Branta'
import type {
  LNDDecodedInvoice,
  LNURLPayResponse
} from '@/types/models/Lightning'
import { bitcoinDestination } from '@/utils/brantaBinding'
import type { DetectedContent } from '@/utils/contentDetector'
import { HttpStatusError } from '@/utils/errors'
import { satsToFiat } from '@/utils/fiat'
import { isAmountlessBolt11Invoice } from '@/utils/lightningInvoiceDecoder'
import { getLndErrorMessage } from '@/utils/lndHttpError'
import {
  buildSendCoinsBody,
  parseBitcoinUriAddress,
  validateLndOnchainSend
} from '@/utils/lndOnchainWallet'
import type { LndOnchainSendValidationReason } from '@/utils/lndOnchainWallet'
import { parsePositiveSats } from '@/utils/lndPayInvoice'
import {
  isLndPayOutcomeUnknown,
  LND_PAY_SEND_IDLE,
  sendLndPayment,
  transitionLndPaySend
} from '@/utils/lndPayMachine'
import {
  decodeLNURL,
  fetchLNURLPayDetails,
  handleLNURLPay,
  isLNURL
} from '@/utils/lnurl'

type PayTab = 'lightning' | 'onchain'

function onchainValidationMessage(
  reason: LndOnchainSendValidationReason
): string {
  if (reason === 'address') {
    return t('lightning.pay.invalidAddress')
  }
  if (reason === 'amount') {
    return t('lightning.pay.invalidAmount')
  }
  if (reason === 'balance') {
    return t('lightning.pay.invalidBalance')
  }
  return t('lightning.pay.invalidFee')
}

function isLightningPaymentInput(text: string) {
  return text.toLowerCase().startsWith('lnbc') || isLNURL(text)
}

function resolveLnurlPayUrl(lnurl: string) {
  return isLNURL(lnurl) ? decodeLNURL(lnurl) : lnurl
}

function showOnchainSendError(error: unknown) {
  toast.error(`${t('lightning.pay.sendFailed')}: ${getLndErrorMessage(error)}`)
}

function showLightningPaymentError(error: unknown) {
  const fallback = t('lightning.pay.paymentFailed')
  if (!(error instanceof Error)) {
    toast.error(fallback)
    return
  }
  if (error instanceof HttpStatusError && error.status === 404) {
    toast.error(t('lightning.pay.paymentExpired'))
    return
  }
  toast.error(error.message || fallback)
}

export default function PayPage() {
  const {
    btcPrice,
    currencyUnit,
    fiatCurrency,
    fiatEnabled,
    privacyMode,
    useZeroPadding
  } = useDisplayPreferences()
  const router = useRouter()
  const { paymentRequest: paymentRequestParam, invoice: invoiceParam } =
    useLocalSearchParams()
  const {
    config,
    getBalance,
    isConnected,
    makeRequest,
    payInvoice,
    sendCoins,
    verifyConnection
  } = useLND()

  const [paymentRequest, setPaymentRequest] = useState('')
  const [amount, setAmount] = useState('')
  const [comment, setComment] = useState('')
  const { state: sendState, send: sendPayEvent } = useStateMachine(
    transitionLndPaySend,
    LND_PAY_SEND_IDLE
  )
  const isSending = sendState.status === 'sending'
  const isSendLocked = sendState.status !== 'idle'
  const [isFetchingDetails, setIsFetchingDetails] = useState(false)
  const detailsRequestId = useRef(0)
  useFetchBitcoinPrice()
  const [cameraModalVisible, setCameraModalVisible] = useState(false)
  const [isLNURLMode, setIsLNURLMode] = useState(false)
  const [lnurlDetails, setLNURLDetails] = useState<LNURLPayResponse | null>(
    null
  )
  const [decodedInvoice, setDecodedInvoice] =
    useState<LNDDecodedInvoice | null>(null)
  const [activeTab, setActiveTab] = useState<PayTab>('lightning')
  const [onchainAddress, setOnchainAddress] = useState('')
  const lightningDestination: BrantaDestination | null = isLNURLMode
    ? null
    : { type: 'bolt11', value: paymentRequest }
  const {
    adopt: adoptBrantaMatch,
    isMismatch: isBrantaMismatch,
    lookup: lookupBrantaDestination,
    mode: brantaLookupMode,
    notice: brantaNotice,
    payee: brantaPayee,
    verifyLatest: verifyBrantaDestination
  } = useBrantaPayeeLookup(
    activeTab === 'onchain'
      ? bitcoinDestination(parseBitcoinUriAddress(onchainAddress) ?? '')
      : lightningDestination
  )
  const [onchainAmountSat, setOnchainAmountSat] = useState(0)
  const [satPerVbyteText, setSatPerVbyteText] = useState('')

  const isAllowed = useServiceAccess('lightning')
  const balanceQuery = useQuery({
    enabled: isAllowed && Boolean(config) && activeTab === 'onchain',
    queryFn: getBalance,
    queryKey: ['lnd', 'onchain-balance', config?.url]
  })
  const confirmedSat = Number(balanceQuery.data?.confirmed_balance ?? 0)
  const onchainAmountMax = Math.max(confirmedSat, DUST_LIMIT)

  async function handleLNURLDetected(lnurl: string) {
    const requestId = detailsRequestId.current + 1
    detailsRequestId.current = requestId
    setIsFetchingDetails(true)
    try {
      const url = resolveLnurlPayUrl(lnurl)
      const details = await fetchLNURLPayDetails(url)
      if (requestId !== detailsRequestId.current) {
        return
      }
      setLNURLDetails(details)
      const minSats = Math.ceil(details.minSendable / MILLISATS_PER_SAT)
      setAmount(minSats.toString())
    } catch {
      if (requestId !== detailsRequestId.current) {
        return
      }
      setLNURLDetails(null)
    }
    if (requestId === detailsRequestId.current) {
      setIsFetchingDetails(false)
    }
  }

  async function decodeInvoice(invoice: string) {
    const requestId = detailsRequestId.current + 1
    detailsRequestId.current = requestId
    setIsFetchingDetails(true)
    try {
      const response = await makeRequest<LNDDecodedInvoice>(
        `/v1/payreq/${invoice}`
      )
      if (requestId !== detailsRequestId.current) {
        return null
      }
      setDecodedInvoice(response)
      setIsFetchingDetails(false)
      return response
    } catch {
      if (requestId === detailsRequestId.current) {
        setDecodedInvoice(null)
        setIsFetchingDetails(false)
      }
      return null
    }
  }

  async function handlePaymentRequestChange(text: string, lookupPayee = false) {
    setPaymentRequest(text)
    if (lookupPayee) {
      void lookupBrantaDestination(text)
    } else {
      adoptBrantaMatch(null)
    }
    const isLNURLInput = isLNURL(text)
    setIsLNURLMode(isLNURLInput)
    setDecodedInvoice(null)
    setLNURLDetails(null)

    if (!isConnected) {
      const isStillConnected = await verifyConnection()
      if (!isStillConnected) {
        toast.error(t('lightning.pay.notConnected'))
        return
      }
    }

    if (isLNURLInput) {
      await handleLNURLDetected(text)
      return
    }
    if (text.toLowerCase().startsWith('lnbc')) {
      const decoded = await decodeInvoice(text)
      if (!decoded) {
        return
      }
      if (isAmountlessBolt11Invoice(decoded)) {
        setAmount('')
      } else {
        setAmount(decoded.num_satoshis)
      }
      return
    }
    detailsRequestId.current += 1
    setIsFetchingDetails(false)
    setDecodedInvoice(null)
  }

  function handleAmountChange(text: string) {
    setAmount(text)
  }

  function failSend(error: unknown, showError: (error: unknown) => void) {
    const outcomeUnknown = isLndPayOutcomeUnknown(error)
    sendPayEvent({ outcomeUnknown, type: 'failed' })
    if (outcomeUnknown) {
      toast.error(t('lightning.pay.outcomeUnknown'))
      return
    }
    showError(error)
  }

  function finishLightningSend(paidInvoice: string | null) {
    if (!paidInvoice) {
      sendPayEvent({ outcomeUnknown: false, type: 'failed' })
      return
    }
    sendPayEvent({ type: 'succeeded' })
    toast.success(t('lightning.pay.paymentSent'))
    useZapFlowStore.getState().reportZapOutcome(paidInvoice, 'success')
    router.back()
  }

  function finishOnchainSend() {
    sendPayEvent({ type: 'succeeded' })
    toast.success(t('lightning.pay.onchainSuccess'))
    router.back()
  }

  const handleSendPayment = async () => {
    if (!paymentRequest) {
      toast.error(t('lightning.pay.enterPaymentRequestError'))
      return
    }

    if (!isLNURLMode && !decodedInvoice) {
      toast.error(t('lightning.pay.waitDecode'))
      return
    }
    await processPayment()
  }

  const processPayment = async () => {
    if (!paymentRequest) {
      return
    }

    if (!isLNURLMode && !decodedInvoice) {
      toast.error(t('lightning.pay.tryAgain'))
      return
    }

    if (isBrantaMismatch(lightningDestination)) {
      toast.error(t('settings.branta.mismatch'))
      return
    }

    if (!sendPayEvent({ rail: 'lightning', type: 'send' })) {
      return
    }
    try {
      const paidInvoice = await sendLightningPayment()
      finishLightningSend(paidInvoice)
    } catch (error) {
      failSend(error, showLightningPaymentError)
    }
  }

  // Resolves to the invoice that was paid, or null when nothing was sent.
  const sendLightningPayment = async (): Promise<string | null> => {
    if (isLNURLMode) {
      const amountSats = parsePositiveSats(amount)
      if (amountSats === null) {
        toast.error(t('lightning.pay.validAmount'))
        return null
      }
      const invoice = await handleLNURLPay(
        paymentRequest,
        amountSats,
        comment || undefined
      )
      await sendLndPayment(() => payInvoice(invoice))
      return invoice
    }
    if (decodedInvoice && isAmountlessBolt11Invoice(decodedInvoice)) {
      const amountSats = parsePositiveSats(amount)
      if (amountSats === null) {
        toast.error(t('lightning.pay.validAmount'))
        return null
      }
      await sendLndPayment(() => payInvoice(paymentRequest, amountSats))
      return paymentRequest
    }
    await sendLndPayment(() => payInvoice(paymentRequest))
    return paymentRequest
  }

  const handleContentScanned = (content: DetectedContent) => {
    setCameraModalVisible(false)
    const raw = content.raw.trim() || content.cleaned.trim()
    if (activeTab === 'onchain') {
      const address = parseBitcoinUriAddress(content.cleaned)
      if (!address) {
        toast.error(t('lightning.pay.invalidAddress'))
        return
      }
      setOnchainAddress(address)
      void lookupBrantaDestination(raw)
      return
    }
    const cleanText = content.cleaned.replace(/^lightning:/i, '')

    if (isLightningPaymentInput(cleanText)) {
      void handlePaymentRequestChange(cleanText, true)
    } else {
      toast.error(t('lightning.pay.invalidQr'))
    }
  }

  const handlePasteFromClipboard = async () => {
    try {
      const text = await Clipboard.getStringAsync()
      if (!text) {
        toast.error(t('lightning.pay.clipboardEmpty'))
        return
      }

      const cleanText = text.trim()

      if (activeTab === 'onchain') {
        const address = parseBitcoinUriAddress(cleanText)
        if (!address) {
          toast.error(t('lightning.pay.invalidAddress'))
          return
        }
        setOnchainAddress(address)
        void lookupBrantaDestination(cleanText)
        return
      }

      if (isLightningPaymentInput(cleanText)) {
        await handlePaymentRequestChange(cleanText, true)
      } else {
        toast.error(t('lightning.pay.invalidClipboard'))
      }
    } catch {
      toast.error(t('lightning.pay.clipboardFailed'))
    }
  }

  function handleOpenCamera() {
    setCameraModalVisible(true)
  }

  function handleCloseCamera() {
    setCameraModalVisible(false)
  }

  function handleOnchainAddressChange(text: string) {
    setOnchainAddress(text)
    adoptBrantaMatch(null)
  }

  function handleTabChange(tab: PayTab) {
    adoptBrantaMatch(null)
    setActiveTab(tab)
  }

  function handleOnchainAmountChange(value: number) {
    setOnchainAmountSat(value)
  }

  function handleFeeChange(text: string) {
    setSatPerVbyteText(text)
  }

  function handleCancel() {
    router.back()
  }

  async function handleSendOnchain() {
    const validation = validateLndOnchainSend({
      address: onchainAddress,
      amountText: String(onchainAmountSat),
      confirmedBalanceSat: confirmedSat,
      satPerVbyteText
    })
    if (!validation.ok) {
      toast.error(onchainValidationMessage(validation.reason))
      return
    }
    const addr = parseBitcoinUriAddress(onchainAddress)
    if (!addr) {
      toast.error(t('lightning.pay.invalidAddress'))
      return
    }
    if (isBrantaMismatch(bitcoinDestination(addr))) {
      toast.error(t('settings.branta.mismatch'))
      return
    }
    if (!sendPayEvent({ rail: 'onchain', type: 'send' })) {
      return
    }
    try {
      await sendLndPayment(() =>
        sendCoins(
          buildSendCoinsBody({
            addr,
            amountSat: validation.amountSat,
            satPerVbyte: validation.satPerVbyte
          })
        )
      )
      finishOnchainSend()
    } catch (error) {
      failSend(error, showOnchainSendError)
    }
  }

  const isAmountlessInvoice =
    decodedInvoice !== null &&
    !isLNURLMode &&
    isAmountlessBolt11Invoice(decodedInvoice)

  const inboundParam = paymentRequestParam || invoiceParam
  const inboundValue = Array.isArray(inboundParam)
    ? inboundParam[0]
    : inboundParam
  const inboundClean = inboundValue
    ? inboundValue.trim().replace(/^lightning:/i, '')
    : ''
  const inboundEnabled = isLightningPaymentInput(inboundClean)

  useQuery({
    enabled: inboundEnabled,
    queryFn: async () => {
      await handlePaymentRequestChange(inboundClean)
      return inboundClean
    },
    queryKey: ['lnd', 'pay-inbound', inboundClean]
  })

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase style={{ letterSpacing: 1 }}>
              {t('lightning.pay.title')}
            </SSText>
          )
        }}
      />
      <SSMainLayout>
        <ScrollView>
          <SSVStack gap="md">
            {sendState.status === 'unknown' ? (
              <SSText color="muted" size="sm">
                {t('lightning.pay.outcomeUnknown')}
              </SSText>
            ) : null}
            <SSPairedTabs<PayTab>
              activeTab={activeTab}
              onChange={handleTabChange}
              primary={{
                key: 'lightning',
                label: t('lightning.pay.lightningTab')
              }}
              secondary={{
                key: 'onchain',
                label: t('lightning.pay.onchainTab')
              }}
            />
            <SSBrantaLookupModal />
            {brantaPayee ? <SSBrantaPayee payee={brantaPayee} /> : null}
            <SSBrantaLookupNotice notice={brantaNotice} />
            {brantaLookupMode === 'manual' ? (
              <SSButton
                label={t('settings.branta.verify')}
                variant="outline"
                onPress={() => {
                  const destination =
                    activeTab === 'onchain' ? onchainAddress : paymentRequest
                  void verifyBrantaDestination(destination)
                }}
              />
            ) : null}
            {activeTab === 'lightning' ? (
              <View>
                <SSVStack>
                  {isFetchingDetails ? (
                    <SSHStack gap="sm" style={styles.fetchingBanner}>
                      <ActivityIndicator color={Colors.gray[400]} />
                      <SSText color="muted" size="sm">
                        {isLNURLMode
                          ? t('lightning.pay.fetchingDetails')
                          : t('lightning.pay.decodingInvoice')}
                      </SSText>
                    </SSHStack>
                  ) : null}
                  <SSVStack gap="sm">
                    <TextInput
                      style={[
                        styles.input,
                        styles.textArea,
                        styles.monospaceInput
                      ]}
                      value={paymentRequest}
                      onChangeText={handlePaymentRequestChange}
                      placeholder={
                        isLNURLMode
                          ? t('lightning.pay.enterLnurl')
                          : t('lightning.pay.enterPaymentRequest')
                      }
                      placeholderTextColor="#666"
                      multiline
                      numberOfLines={6}
                      editable={!isFetchingDetails}
                    />

                    <SSHStack gap="sm" style={styles.actionButtons}>
                      <SSButton
                        label={t('common.paste')}
                        onPress={handlePasteFromClipboard}
                        variant="subtle"
                        style={[styles.actionButton, styles.buttonWithIcon]}
                        disabled={isFetchingDetails}
                      />
                      <SSButton
                        label={t('lightning.invoice.scanQr')}
                        onPress={handleOpenCamera}
                        variant="subtle"
                        style={[styles.actionButton, styles.buttonWithIcon]}
                        disabled={isFetchingDetails}
                      />
                    </SSHStack>
                  </SSVStack>
                  {decodedInvoice && !isLNURLMode && (
                    <SSPaymentDetails
                      decodedInvoice={decodedInvoice}
                      showCreated
                      showPaymentHash
                      fiatCurrency={fiatCurrency}
                      privacyMode={privacyMode}
                      btcPrice={btcPrice}
                      fiatEnabled={fiatEnabled}
                    />
                  )}
                  {isAmountlessInvoice ? (
                    <SSVStack gap="xs">
                      <SSText color="muted" size="sm">
                        {t('lightning.pay.amountlessHint')}
                      </SSText>
                      <SSText color="muted">{t('lightning.pay.amount')}</SSText>
                      <SSTextInput
                        align="left"
                        keyboardType="numeric"
                        onChangeText={handleAmountChange}
                        placeholder={t(
                          'lightning.invoice.amountPlaceholderSats'
                        )}
                        value={amount}
                      />
                      {parsePositiveSats(amount) !== null ? (
                        <SSText color="muted" size="sm">
                          {privacyMode
                            ? `≈ •••• ${fiatCurrency}`
                            : `≈ ${satsToFiat(
                                Number(amount),
                                btcPrice,
                                fiatEnabled
                              ).toLocaleString('en-US', {
                                maximumFractionDigits: 2,
                                minimumFractionDigits: 2
                              })} ${fiatCurrency}`}
                        </SSText>
                      ) : null}
                    </SSVStack>
                  ) : null}
                  {isLNURLMode && (
                    <SSLNURLDetails
                      lnurlDetails={lnurlDetails}
                      isFetching={isFetchingDetails}
                      showCommentInfo
                      amount={amount}
                      onAmountChange={handleAmountChange}
                      comment={comment}
                      onCommentChange={setComment}
                      inputStyles={styles.input}
                      fiatCurrency={fiatCurrency}
                      privacyMode={privacyMode}
                      btcPrice={btcPrice}
                      fiatEnabled={fiatEnabled}
                    />
                  )}
                </SSVStack>
                <SSVStack style={styles.actions}>
                  <SSButton
                    label={t('lightning.pay.sendPayment')}
                    onPress={handleSendPayment}
                    variant="secondary"
                    loading={isSending || isFetchingDetails}
                    disabled={
                      isSendLocked ||
                      !paymentRequest.trim() ||
                      ((isLNURLMode || isAmountlessInvoice) &&
                        parsePositiveSats(amount) === null) ||
                      (!isLNURLMode && !decodedInvoice) ||
                      isFetchingDetails
                    }
                    style={styles.button}
                  />
                  <SSButton
                    label={t('common.cancel')}
                    onPress={handleCancel}
                    variant="ghost"
                    style={styles.button}
                    disabled={isFetchingDetails}
                  />
                </SSVStack>
              </View>
            ) : (
              <SSVStack gap="md">
                <SSVStack gap="xs">
                  <SSText color="muted" size="sm">
                    {t('lightning.pay.confirmedBalance')}
                  </SSText>
                  {balanceQuery.isLoading ? (
                    <SSText color="muted">{t('common.loading')}</SSText>
                  ) : (
                    <SSHStack gap="xs" style={styles.balanceRow}>
                      <SSAmountDisplay
                        amount={confirmedSat}
                        currency={currencyUnit}
                        noColor
                        privacyMode={privacyMode}
                        showSign={false}
                        textSize="xl"
                        useZeroPadding={useZeroPadding}
                      />
                    </SSHStack>
                  )}
                </SSVStack>
                <SSFormLayout>
                  <SSFormLayout.Item>
                    <SSTextInput
                      align="left"
                      onChangeText={handleOnchainAddressChange}
                      placeholder={t('lightning.pay.addressPlaceholder')}
                      value={onchainAddress}
                    />
                    <SSHStack gap="sm" style={styles.actionButtons}>
                      <SSButton
                        label={t('common.paste')}
                        onPress={handlePasteFromClipboard}
                        variant="subtle"
                        style={styles.actionButton}
                      />
                      <SSButton
                        label={t('lightning.invoice.scanQr')}
                        onPress={handleOpenCamera}
                        variant="subtle"
                        style={styles.actionButton}
                      />
                    </SSHStack>
                  </SSFormLayout.Item>
                  <SSFormLayout.Item>
                    <SSFormLayout.Label
                      center={false}
                      label={t('lightning.pay.amount')}
                    />
                    <SSAmountInput
                      btcPrice={btcPrice}
                      fiatCurrency={fiatCurrency}
                      fiatEnabled={fiatEnabled}
                      privacyMode={privacyMode}
                      max={onchainAmountMax}
                      min={DUST_LIMIT}
                      onValueChange={handleOnchainAmountChange}
                      remainingSats={confirmedSat}
                      value={onchainAmountSat}
                    />
                  </SSFormLayout.Item>
                  <SSFormLayout.Item>
                    <SSFormLayout.Label
                      center={false}
                      label={t('lightning.pay.feeRate')}
                    />
                    <SSNumberInput
                      allowValidEmpty
                      alwaysTriggerOnChange
                      max={LND_OPEN_CHANNEL_MAX_SAT_PER_VBYTE}
                      min={1}
                      onChangeText={handleFeeChange}
                      value={satPerVbyteText}
                    />
                  </SSFormLayout.Item>
                </SSFormLayout>
                <SSVStack style={styles.actions}>
                  <SSButton
                    label={t('lightning.pay.onchainSend')}
                    disabled={isSendLocked}
                    loading={isSending}
                    onPress={handleSendOnchain}
                    variant="secondary"
                    style={styles.button}
                  />
                  <SSButton
                    label={t('common.cancel')}
                    onPress={handleCancel}
                    variant="ghost"
                    style={styles.button}
                  />
                </SSVStack>
              </SSVStack>
            )}
          </SSVStack>
        </ScrollView>
      </SSMainLayout>
      <SSCameraModal
        visible={cameraModalVisible}
        onClose={handleCloseCamera}
        onContentScanned={handleContentScanned}
        context={activeTab === 'onchain' ? 'bitcoin' : 'lightning'}
        title={
          activeTab === 'onchain'
            ? t('lightning.pay.scanOnchainTitle')
            : t('lightning.pay.scanLightningTitle')
        }
      />
    </>
  )
}

const styles = StyleSheet.create({
  actionButton: {
    flex: 1
  },
  actionButtons: {
    width: '100%'
  },
  actions: {
    gap: 12,
    marginTop: 16
  },
  balanceRow: {
    alignItems: 'baseline'
  },
  button: {
    width: '100%'
  },
  buttonIcon: {
    marginRight: 4
  },
  buttonWithIcon: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center'
  },
  fetchingBanner: {
    justifyContent: 'center',
    marginBottom: 8,
    width: '100%'
  },
  fiatAmount: {
    marginLeft: 4,
    marginTop: 4
  },
  input: {
    backgroundColor: '#242424',
    borderRadius: 3,
    color: 'white',
    fontSize: 16,
    padding: 12
  },
  monospaceInput: {
    fontFamily: Typography.geistMonoRegular,
    fontSize: 14,
    letterSpacing: 0.5
  },
  textArea: {
    height: 180,
    textAlignVertical: 'top'
  }
})
