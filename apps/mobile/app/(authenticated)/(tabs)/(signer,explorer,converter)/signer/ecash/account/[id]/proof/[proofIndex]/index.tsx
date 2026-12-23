import * as Clipboard from 'expo-clipboard'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { encodeProofsAsToken } from '@/api/ecash'
import SSAmountDisplay from '@/components/SSAmountDisplay'
import SSButton from '@/components/SSButton'
import SSEcashTokenQR from '@/components/SSEcashTokenQR'
import SSNFCModal from '@/components/SSNFCModal'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { useEcashAccountState } from '@/hooks/useEcashAccountState'
import { useNFCEmitter } from '@/hooks/useNFCEmitter'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import { Colors, Sizes, Typography } from '@/styles'
import { formatFiatPrice } from '@/utils/format'

export default function EcashProofDetailPage() {
  const router = useRouter()
  const { proofIndex } = useLocalSearchParams<{ proofIndex: string }>()
  const { proofs, mints, counters } = useEcashAccountState()
  const { isHardwareSupported: nfcHardwareSupported } = useNFCEmitter()

  const [tokenVersion, setTokenVersion] = useState<'v3' | 'v4'>('v4')
  const [token, setToken] = useState<string | null>(null)
  const [nfcModalVisible, setNfcModalVisible] = useState(false)

  const [currencyUnit, privacyMode, useZeroPadding] = useSettingsStore(
    useShallow((state) => [
      state.currencyUnit,
      state.privacyMode,
      state.useZeroPadding
    ])
  )
  const [fiatCurrency, btcPrice] = usePriceStore(
    useShallow((state) => [state.fiatCurrency, state.btcPrice])
  )

  const index = Number(proofIndex)
  const proof = proofs[index]

  if (!proof) {
    return (
      <SSMainLayout>
        <Stack.Screen
          options={{
            headerTitle: () => (
              <SSText uppercase>{t('ecash.proofDetail.title')}</SSText>
            )
          }}
        />
        <SSVStack gap="md">
          <SSText color="muted">{t('ecash.transactionDetail.notFound')}</SSText>
          <SSButton
            label={t('common.goBack')}
            onPress={() => router.back()}
            variant="outline"
          />
        </SSVStack>
      </SSMainLayout>
    )
  }

  const allKeysets = mints.flatMap((mint) => mint.keysets)
  const keyset = allKeysets.find((ks) => ks.id === proof.id)
  const keysetCounters = counters
    ? Object.fromEntries(counters.map((c) => [c.keysetId, c.counter]))
    : undefined
  const counter = keysetCounters?.[proof.id]

  function handleCreateToken() {
    const encoded = encodeProofsAsToken(
      proof.mintUrl,
      [proof],
      undefined,
      tokenVersion
    )
    setToken(encoded)
    toast.success(t('ecash.proofDetail.tokenCreated'))
  }

  function handleVersionChange(version: 'v3' | 'v4') {
    setTokenVersion(version)
    if (token) {
      const encoded = encodeProofsAsToken(
        proof.mintUrl,
        [proof],
        undefined,
        version
      )
      setToken(encoded)
    }
  }

  async function handleCopyToken() {
    if (!token) {
      return
    }
    try {
      await Clipboard.setStringAsync(token)
      toast.success(t('common.copiedToClipboard'))
    } catch {
      toast.error(t('ecash.error.failedToCopy'))
    }
  }

  function handleEmitNFC() {
    if (!token) {
      return
    }
    setNfcModalVisible(true)
  }

  function handleCloseNFCModal() {
    setNfcModalVisible(false)
  }

  async function handleCopySecret() {
    try {
      await Clipboard.setStringAsync(proof.secret)
      toast.success(t('common.copiedToClipboard'))
    } catch {
      toast.error(t('ecash.error.failedToCopy'))
    }
  }

  async function handleCopyC() {
    try {
      await Clipboard.setStringAsync(proof.C)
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
            <SSText uppercase>{t('ecash.proofDetail.title')}</SSText>
          )
        }}
      />
      <SSScrollView showsVerticalScrollIndicator={false}>
        <SSVStack gap="lg">
          <SSVStack gap="xs" style={styles.amountSection}>
            <SSText color="muted" size="xs" uppercase>
              {t('ecash.proofDetail.amount')}
            </SSText>
            <SSHStack gap="xs" style={{ alignItems: 'baseline' }}>
              <SSAmountDisplay
                privacyMode={privacyMode}
                amount={proof.amount}
                decimals={0}
                useZeroPadding={useZeroPadding}
                currency={currencyUnit}
                textSize="4xl"
                weight="ultralight"
                letterSpacing={Typography.amountLetterSpacing.header}
                unitSize="xl"
              />
            </SSHStack>
            {btcPrice > 0 && (
              <SSHStack gap="xs" style={{ alignItems: 'baseline' }}>
                <SSText color="muted">
                  {privacyMode
                    ? '••••'
                    : formatFiatPrice(proof.amount, btcPrice)}
                </SSText>
                <SSText size="xs" style={{ color: Colors.gray[500] }}>
                  {fiatCurrency}
                </SSText>
              </SSHStack>
            )}
          </SSVStack>

          <SSVStack gap="sm">
            <SSVStack gap="none">
              <SSText color="muted" size="xs" uppercase>
                {t('ecash.proofs.keysetId')}
              </SSText>
              <SSHStack gap="xs" style={{ alignItems: 'center' }}>
                <SSText type="mono" size="xs">
                  {proof.id}
                </SSText>
                {keyset && (
                  <SSText
                    size="xs"
                    style={{
                      color: keyset.active ? Colors.success : Colors.gray[500]
                    }}
                  >
                    {keyset.active
                      ? t('ecash.proofs.active')
                      : t('ecash.proofs.inactive')}
                  </SSText>
                )}
              </SSHStack>
            </SSVStack>

            <SSVStack gap="none">
              <SSText color="muted" size="xs" uppercase>
                {t('ecash.proofs.secret')}
              </SSText>
              <SSText
                type="mono"
                size="xs"
                numberOfLines={2}
                onPress={handleCopySecret}
              >
                {privacyMode ? '••••••••••••••••' : proof.secret}
              </SSText>
            </SSVStack>

            <SSVStack gap="none">
              <SSText color="muted" size="xs" uppercase>
                {t('ecash.proofs.blindingFactor')}
              </SSText>
              <SSText
                type="mono"
                size="xs"
                numberOfLines={2}
                onPress={handleCopyC}
              >
                {privacyMode ? '••••••••••••••••' : proof.C}
              </SSText>
            </SSVStack>

            {proof.mintUrl && (
              <SSVStack gap="none">
                <SSText color="muted" size="xs" uppercase>
                  {t('ecash.proofs.mintUrl')}
                </SSText>
                <SSText type="mono" size="xs" numberOfLines={1}>
                  {proof.mintUrl}
                </SSText>
              </SSVStack>
            )}

            {counter !== undefined && (
              <SSVStack gap="none">
                <SSText color="muted" size="xs" uppercase>
                  {t('ecash.proofs.derivationCounter')}
                </SSText>
                <SSText type="mono" size="xs">
                  {counter}
                </SSText>
              </SSVStack>
            )}
          </SSVStack>

          <SSVStack gap="sm">
            {!token ? (
              <>
                <SSHStack gap="sm">
                  <Pressable
                    onPress={() => handleVersionChange('v4')}
                    style={[
                      styles.toggleTab,
                      tokenVersion === 'v4'
                        ? styles.toggleTabActive
                        : styles.toggleTabInactive
                    ]}
                  >
                    <SSText
                      center
                      uppercase
                      weight="medium"
                      style={{
                        color:
                          tokenVersion === 'v4' ? Colors.white : Colors.gray[50]
                      }}
                    >
                      {t('ecash.send.tokenV4')}
                    </SSText>
                  </Pressable>
                  <Pressable
                    onPress={() => handleVersionChange('v3')}
                    style={[
                      styles.toggleTab,
                      tokenVersion === 'v3'
                        ? styles.toggleTabActive
                        : styles.toggleTabInactive
                    ]}
                  >
                    <SSText
                      center
                      uppercase
                      weight="medium"
                      style={{
                        color:
                          tokenVersion === 'v3' ? Colors.white : Colors.gray[50]
                      }}
                    >
                      {t('ecash.send.tokenV3')}
                    </SSText>
                  </Pressable>
                </SSHStack>
                <SSButton
                  label={t('ecash.proofDetail.createToken')}
                  onPress={handleCreateToken}
                  variant="gradient"
                  gradientType="special"
                />
                <SSText color="muted" size="xs">
                  {t('ecash.proofDetail.exportStaysInWallet')}
                </SSText>
              </>
            ) : (
              <SSVStack gap="md">
                <SSHStack gap="sm">
                  <Pressable
                    onPress={() => handleVersionChange('v4')}
                    style={[
                      styles.toggleTab,
                      tokenVersion === 'v4'
                        ? styles.toggleTabActive
                        : styles.toggleTabInactive
                    ]}
                  >
                    <SSText
                      center
                      uppercase
                      weight="medium"
                      style={{
                        color:
                          tokenVersion === 'v4' ? Colors.white : Colors.gray[50]
                      }}
                    >
                      {t('ecash.send.tokenV4')}
                    </SSText>
                  </Pressable>
                  <Pressable
                    onPress={() => handleVersionChange('v3')}
                    style={[
                      styles.toggleTab,
                      tokenVersion === 'v3'
                        ? styles.toggleTabActive
                        : styles.toggleTabInactive
                    ]}
                  >
                    <SSText
                      center
                      uppercase
                      weight="medium"
                      style={{
                        color:
                          tokenVersion === 'v3' ? Colors.white : Colors.gray[50]
                      }}
                    >
                      {t('ecash.send.tokenV3')}
                    </SSText>
                  </Pressable>
                </SSHStack>
                <SSEcashTokenQR token={token}>
                  <SSTextInput
                    value={token}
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
                      onPress={handleEmitNFC}
                      variant="subtle"
                      disabled={!nfcHardwareSupported}
                      style={{ flex: 1 }}
                    />
                  </SSHStack>
                </SSEcashTokenQR>
              </SSVStack>
            )}
          </SSVStack>
        </SSVStack>
      </SSScrollView>
      <SSNFCModal
        visible={nfcModalVisible}
        onClose={handleCloseNFCModal}
        onContentRead={() => undefined}
        mode="write"
        dataToWrite={token ?? ''}
        payloadKind="cashu"
      />
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  amountSection: {
    alignItems: 'center',
    paddingVertical: 12
  },
  toggleTab: {
    alignItems: 'center',
    borderRadius: Sizes.button.borderRadius,
    flex: 1,
    height: Sizes.button.height,
    justifyContent: 'center'
  },
  toggleTabActive: {
    borderColor: Colors.gray[75],
    borderWidth: 1
  },
  toggleTabInactive: {
    backgroundColor: Colors.gray[800]
  },
  tokenInput: {
    fontFamily: Typography.geistMonoRegular,
    fontSize: 12,
    height: 'auto',
    minHeight: 100,
    padding: 12,
    textAlignVertical: 'top'
  }
})
