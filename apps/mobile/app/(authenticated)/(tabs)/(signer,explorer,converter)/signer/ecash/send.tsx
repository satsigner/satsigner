import * as Clipboard from 'expo-clipboard'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Pressable, StyleSheet, useWindowDimensions } from 'react-native'
import type { ViewInstance } from 'react-native'
import { toast } from 'sonner-native'

import SSAmountInput from '@/components/SSAmountInput'
import SSButton from '@/components/SSButton'
import SSCameraModal from '@/components/SSCameraModal'
import SSEcashLightningTabs from '@/components/SSEcashLightningTabs'
import SSEcashMintSelector from '@/components/SSEcashMintSelector'
import SSLNURLDetails from '@/components/SSLNURLDetails'
import SSNFCModal from '@/components/SSNFCModal'
import SSPaymentDetails from '@/components/SSPaymentDetails'
import SSShareableQR from '@/components/SSShareableQR'
import SSShareButton from '@/components/SSShareButton'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { useAnimatedQrFrameCycle } from '@/hooks/useAnimatedQrFrameCycle'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { ANIMATED_QR_INTERVAL_MS, useEcashSend } from '@/hooks/useEcashSend'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Sizes, Typography } from '@/styles'
import type { DetectedContent } from '@/utils/contentDetector'
import { describeTokenRoute } from '@/utils/ecashMintRoute'

export default function EcashSendPage() {
  const { btcPrice, fiatCurrency, fiatEnabled, privacyMode } =
    useDisplayPreferences()
  const { invoice: invoiceParam } = useLocalSearchParams()
  const [activeTab, setActiveTab] = useState<'ecash' | 'lightning'>('ecash')
  const [cameraModalVisible, setCameraModalVisible] = useState(false)
  const [nfcModalVisible, setNfcModalVisible] = useState(false)
  const qrRef = useRef<ViewInstance>(null)

  const {
    activeAccount,
    amount,
    animatedQR,
    applyInvoiceInput,
    comment,
    currentChunkIndex,
    decodedInvoice,
    generatedToken,
    generateToken,
    getQRValue,
    getTokenURFragments,
    handleInvoiceChange,
    invoice,
    isFetchingLNURL,
    isGenerating,
    isLNURLMode,
    isMelting,
    lnurlDetails,
    meltTokens,
    memo,
    mints,
    nfcHardwareSupported,
    proofs,
    selectedMint,
    setAmount,
    setAnimatedQR,
    setComment,
    setCurrentChunkIndex,
    setMemo,
    setSelectedMint,
    setTokenVersion,
    spendableSats,
    statusMessage,
    tokenRoute,
    tokenVersion
  } = useEcashSend()

  const { width } = useWindowDimensions()
  const qrSize = Math.floor(width * 0.88)
  const routeLabel = describeTokenRoute(tokenRoute, mints)

  const applyInvoiceParam = useEffectEvent((invoiceValue: string) => {
    handleInvoiceChange(invoiceValue)
  })

  useEffect(() => {
    if (invoiceParam) {
      const invoiceValue = Array.isArray(invoiceParam)
        ? invoiceParam[0]
        : invoiceParam
      if (invoiceValue) {
        setActiveTab('lightning')
        applyInvoiceParam(invoiceValue)
      }
    }
  }, [invoiceParam])

  const chunks = getTokenURFragments()
  const totalChunks = chunks.length
  const isMultiPart = totalChunks > 1

  useAnimatedQrFrameCycle(
    () => setCurrentChunkIndex((prev) => (prev + 1) % totalChunks),
    ANIMATED_QR_INTERVAL_MS,
    animatedQR && isMultiPart
  )

  async function handlePasteInvoice() {
    try {
      const clipboardText = await Clipboard.getStringAsync()
      if (clipboardText) {
        await applyInvoiceInput(clipboardText, t('ecash.success.invoicePasted'))
      } else {
        toast.error(t('ecash.error.noTextInClipboard'))
      }
    } catch {
      toast.error(t('ecash.error.failedToPaste'))
    }
  }

  function handleContentScanned(content: DetectedContent) {
    setCameraModalVisible(false)
    applyInvoiceInput(content.cleaned, t('ecash.success.invoiceScanned'))
  }

  async function handleCopyToken() {
    try {
      await Clipboard.setStringAsync(generatedToken)
      toast.success(t('common.copiedToClipboard'))
    } catch {
      toast.error(t('ecash.error.failedToCopy'))
    }
  }

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSVStack gap="none" itemsCenter>
              <SSText uppercase>{t('ecash.send.title')}</SSText>
              {activeAccount && (
                <SSText size="xs" color="muted">
                  {activeAccount.name}
                </SSText>
              )}
            </SSVStack>
          )
        }}
      />
      <SSScrollView>
        <SSVStack gap="lg" style={{ paddingBottom: 60 }}>
          <SSEcashLightningTabs
            activeTab={activeTab}
            ecashLabel={t('ecash.send.ecashTab')}
            lightningLabel={t('ecash.send.lightningTab')}
            onChange={setActiveTab}
          />
          {activeTab === 'ecash' && (
            <SSVStack gap="md">
              <SSEcashMintSelector
                mints={mints}
                selectedMint={selectedMint}
                onSelect={setSelectedMint}
                proofs={proofs}
              />
              <SSVStack gap="xs">
                <SSText size="xs" uppercase>
                  {t('ecash.send.amount')}
                </SSText>
                <SSAmountInput
                  btcPrice={btcPrice}
                  fiatCurrency={fiatCurrency}
                  fiatEnabled={fiatEnabled}
                  privacyMode={privacyMode}
                  value={Number.parseInt(amount, 10) || 0}
                  onValueChange={(value) => setAmount(value.toString())}
                  min={0}
                  max={spendableSats}
                  remainingSats={spendableSats}
                />
              </SSVStack>
              {routeLabel ? (
                <SSText color="muted" size="xs">
                  {routeLabel}
                </SSText>
              ) : null}
              <SSVStack gap="xs">
                <SSText size="xs" uppercase>
                  {t('ecash.send.memo')}
                </SSText>
                <SSTextInput
                  value={memo}
                  onChangeText={setMemo}
                  placeholder={t('ecash.send.memoPlaceholder')}
                  multiline
                />
              </SSVStack>
              <SSButton
                label={t('ecash.send.generateToken')}
                onPress={generateToken}
                loading={isGenerating}
                variant="gradient"
                gradientType="special"
              />

              {generatedToken && (
                <SSVStack gap="sm">
                  <SSHStack gap="sm">
                    <Pressable
                      onPress={() => setTokenVersion('v4')}
                      style={[
                        styles.qrToggleTab,
                        tokenVersion === 'v4'
                          ? styles.qrToggleTabActive
                          : styles.qrToggleTabInactive
                      ]}
                    >
                      <SSText
                        center
                        uppercase
                        weight="medium"
                        style={{
                          color:
                            tokenVersion === 'v4'
                              ? Colors.white
                              : Colors.gray[50]
                        }}
                      >
                        {t('ecash.send.tokenV4')}
                      </SSText>
                    </Pressable>
                    <Pressable
                      onPress={() => setTokenVersion('v3')}
                      style={[
                        styles.qrToggleTab,
                        tokenVersion === 'v3'
                          ? styles.qrToggleTabActive
                          : styles.qrToggleTabInactive
                      ]}
                    >
                      <SSText
                        center
                        uppercase
                        weight="medium"
                        style={{
                          color:
                            tokenVersion === 'v3'
                              ? Colors.white
                              : Colors.gray[50]
                        }}
                      >
                        {t('ecash.send.tokenV3')}
                      </SSText>
                    </Pressable>
                  </SSHStack>
                  <SSVStack gap="xs" itemsCenter>
                    <SSShareableQR
                      qrRef={qrRef}
                      value={getQRValue(chunks)}
                      size={qrSize}
                      ecl={animatedQR && isMultiPart ? 'M' : 'H'}
                      hideShareButton
                    />
                    <SSText color="muted" size="xs" style={styles.chunkCounter}>
                      {animatedQR && isMultiPart
                        ? `${(currentChunkIndex % totalChunks) + 1} / ${totalChunks}`
                        : ''}
                    </SSText>
                    {isMultiPart && (
                      <SSHStack gap="sm">
                        <Pressable
                          onPress={() => setAnimatedQR(false)}
                          style={[
                            styles.qrToggleTab,
                            animatedQR
                              ? styles.qrToggleTabInactive
                              : styles.qrToggleTabActive
                          ]}
                        >
                          <SSText
                            center
                            uppercase
                            weight="medium"
                            style={{
                              color: animatedQR ? Colors.gray[50] : Colors.white
                            }}
                          >
                            {t('ecash.send.staticQR')}
                          </SSText>
                        </Pressable>
                        <Pressable
                          onPress={() => setAnimatedQR(true)}
                          style={[
                            styles.qrToggleTab,
                            animatedQR
                              ? styles.qrToggleTabActive
                              : styles.qrToggleTabInactive
                          ]}
                        >
                          <SSText
                            center
                            uppercase
                            weight="medium"
                            style={{
                              color: animatedQR ? Colors.white : Colors.gray[50]
                            }}
                          >
                            {t('ecash.send.animatedQR')}
                          </SSText>
                        </Pressable>
                      </SSHStack>
                    )}
                  </SSVStack>
                  <SSText color="muted" size="xs" uppercase>
                    {t('ecash.send.generatedToken')}
                  </SSText>
                  <SSTextInput
                    value={generatedToken}
                    multiline
                    editable={false}
                    style={styles.tokenInput}
                  />
                  <SSHStack gap="sm">
                    <SSButton
                      label={t('common.copy')}
                      onPress={handleCopyToken}
                      variant="subtle"
                      style={{ flex: 1 }}
                    />
                    <SSButton
                      label={t('common.emitNFC')}
                      onPress={() => setNfcModalVisible(true)}
                      variant="subtle"
                      disabled={!nfcHardwareSupported || !generatedToken}
                      style={{ flex: 1 }}
                    />
                  </SSHStack>
                  {!(animatedQR && isMultiPart) && (
                    <SSShareButton qrRef={qrRef} />
                  )}
                </SSVStack>
              )}
            </SSVStack>
          )}
          {activeTab === 'lightning' && (
            <SSVStack gap="md">
              <SSEcashMintSelector
                mints={mints}
                selectedMint={selectedMint}
                onSelect={setSelectedMint}
                proofs={proofs}
              />
              <SSVStack gap="sm">
                <SSText uppercase>{t('ecash.send.lightningInvoice')}</SSText>
                <SSTextInput
                  value={invoice}
                  onChangeText={handleInvoiceChange}
                  placeholder={isLNURLMode ? 'lightning:LNURL1...' : 'lnbc...'}
                  multiline
                  style={styles.invoiceInput}
                />

                <SSHStack gap="sm">
                  <SSButton
                    label={t('common.paste')}
                    onPress={handlePasteInvoice}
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

                {decodedInvoice && !isLNURLMode && (
                  <SSPaymentDetails
                    decodedInvoice={decodedInvoice}
                    fiatCurrency={fiatCurrency}
                    privacyMode={privacyMode}
                    btcPrice={btcPrice}
                    fiatEnabled={fiatEnabled}
                  />
                )}

                {isLNURLMode && (
                  <SSLNURLDetails
                    lnurlDetails={lnurlDetails}
                    isFetching={isFetchingLNURL}
                    showCommentInfo
                    amount={amount}
                    onAmountChange={setAmount}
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
              <SSButton
                label={t('ecash.send.meltTokens')}
                onPress={meltTokens}
                loading={isMelting || isFetchingLNURL}
                variant="gradient"
                gradientType="special"
              />

              {statusMessage && (
                <SSText color="muted" size="sm">
                  {statusMessage}
                </SSText>
              )}
            </SSVStack>
          )}
        </SSVStack>
      </SSScrollView>
      <SSNFCModal
        visible={nfcModalVisible}
        mode="write"
        dataToWrite={generatedToken}
        payloadKind="cashu"
        onClose={() => setNfcModalVisible(false)}
        onContentRead={() => undefined}
      />
      <SSCameraModal
        visible={cameraModalVisible}
        onClose={() => setCameraModalVisible(false)}
        onContentScanned={handleContentScanned}
        context="ecash"
        title={t('ecash.send.scanLightningInvoice')}
      />
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  chunkCounter: {
    height: 16
  },
  input: {
    backgroundColor: Colors.gray[850],
    borderRadius: 3,
    color: 'white',
    fontSize: 16,
    padding: 12
  },
  invoiceInput: {
    fontFamily: Typography.geistMonoRegular,
    fontSize: 12,
    height: 'auto',
    padding: 10
  },
  qrToggleTab: {
    alignItems: 'center',
    borderRadius: Sizes.button.borderRadius,
    flex: 1,
    height: Sizes.button.height,
    justifyContent: 'center'
  },
  qrToggleTabActive: {
    borderColor: Colors.gray[75],
    borderWidth: 1
  },
  qrToggleTabInactive: {
    backgroundColor: Colors.gray[800]
  },
  tokenInput: {
    fontFamily: Typography.geistMonoRegular,
    fontSize: 12,
    height: 'auto',
    minHeight: 100,
    padding: 10,
    textAlignVertical: 'top'
  }
})
