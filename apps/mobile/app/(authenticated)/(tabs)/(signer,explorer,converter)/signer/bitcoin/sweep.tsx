import { Stack, useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import SSButton from '@/components/SSButton'
import SSCameraModal from '@/components/SSCameraModal'
import SSRadioButton from '@/components/SSRadioButton'
import SSScreenCaptureGuard from '@/components/SSScreenCaptureGuard'
import SSSelectModal from '@/components/SSSelectModal'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import SSFormLayout from '@/layouts/SSFormLayout'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { discoverSweepUtxos, executeWifSweep } from '@/services/wifSweep'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { useWifSweepDraftStore } from '@/store/wifSweepDraft'
import type { WifDecodeResult } from '@/types/models/Wif'
import type { SweepUtxo } from '@/types/models/WifSweep'
import { getArkSweepDestinations } from '@/utils/arkOnchainSweep'
import { decryptBip38, isBip38 } from '@/utils/bip38'
import type { DetectedContent } from '@/utils/contentDetector'
import { formatNumber } from '@/utils/format'
import { decodeWif, encodeWif } from '@/utils/wif'
import { computeSweepEstimate, MIN_SWEEP_FEE_RATE } from '@/utils/wifSweep'

// Placeholder P2WPKH output estimate used before a specific destination address
// is reserved so fee previews stay accurate without burning a receive address.
const PREVIEW_PLACEHOLDER_ADDRESS_MAINNET =
  'bc1qs5g58y64vzls986hnrz3atj6p2tcdqqgvu5g5c'
const PREVIEW_PLACEHOLDER_ADDRESS_TESTNET =
  'tb1q96p9wfdt5esw7vgdzyrvwh6u0ta6qzspsajes3'

function wifInputError(
  text: string,
  decoded: WifDecodeResult,
  encrypted: boolean
) {
  if (!text.trim() || decoded.ok || encrypted) {
    return
  }
  if (decoded.reason === 'network') {
    return t('account.import.wif.networkMismatch')
  }
  return t('account.import.wif.invalid')
}

export default function SweepPrivateKey() {
  const router = useRouter()
  const accounts = useAccountsStore((state) => state.accounts)
  const [network, nextBlockFee, server] = useBlockchainStore(
    useShallow((state) => [
      state.selectedNetwork,
      state.nextBlockFee,
      state.configs[state.selectedNetwork].server
    ])
  )
  const [draftRawKey, draftDestinationId, clearSweepDraft] =
    useWifSweepDraftStore(
      useShallow((state) => [
        state.rawKey,
        state.destinationAccountId,
        state.clearDraft
      ])
    )

  const eligibleDestinations = getArkSweepDestinations(accounts, network)
  const defaultDestinationId =
    eligibleDestinations.find((acc) => acc.id === draftDestinationId)?.id ??
    eligibleDestinations[0]?.id ??
    ''

  const [rawKey, setRawKey] = useState(() => draftRawKey ?? '')
  const [bip38Passphrase, setBip38Passphrase] = useState('')
  const [bip38Error, setBip38Error] = useState('')
  const [decrypting, setDecrypting] = useState(false)
  const [cameraVisible, setCameraVisible] = useState(false)

  const [destinationId, setDestinationId] = useState(defaultDestinationId)
  const [destinationModalVisible, setDestinationModalVisible] = useState(false)
  const [feeRateInput, setFeeRateInput] = useState(() =>
    String(Math.max(MIN_SWEEP_FEE_RATE, Math.ceil(nextBlockFee ?? 2)))
  )

  const [scanning, setScanning] = useState(false)
  const [scanned, setScanned] = useState(false)
  const [scanError, setScanError] = useState('')
  const [utxos, setUtxos] = useState<SweepUtxo[]>([])
  const [broadcasting, setBroadcasting] = useState(false)

  const encrypted = isBip38(rawKey)
  const decoded = decodeWif(rawKey, network)
  const destinationAccount = eligibleDestinations.find(
    (acc) => acc.id === destinationId
  )
  const parsedFeeRate = Number(feeRateInput)
  const validFeeRate =
    Number.isFinite(parsedFeeRate) && parsedFeeRate >= MIN_SWEEP_FEE_RATE

  const previewAddress =
    network === 'bitcoin'
      ? PREVIEW_PLACEHOLDER_ADDRESS_MAINNET
      : PREVIEW_PLACEHOLDER_ADDRESS_TESTNET

  const estimate =
    scanned && validFeeRate
      ? computeSweepEstimate({
          destinationAddress: previewAddress,
          feeRateSatPerVb: parsedFeeRate,
          network,
          utxos
        })
      : undefined

  function handleKeyChange(text: string) {
    setRawKey(text)
    setBip38Error('')
    setScanned(false)
    setScanError('')
    setUtxos([])
  }

  async function scanKeyBalance(privateKeyHex: string, compressed: boolean) {
    setScanning(true)
    setScanError('')
    setScanned(false)
    try {
      const found = await discoverSweepUtxos({
        compressed,
        network,
        privateKeyHex,
        server
      })
      setUtxos(found)
      setScanned(true)
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t('account.sweep.error.scanFailed')
      setScanError(message)
      setUtxos([])
    }
    setScanning(false)
  }

  async function handleUnlockBip38() {
    if (!encrypted || !bip38Passphrase) {
      return
    }
    setDecrypting(true)
    setBip38Error('')
    const result = await decryptBip38(rawKey, bip38Passphrase)
    setDecrypting(false)
    if (!result.ok) {
      setBip38Error(
        result.reason === 'wrongPassphrase'
          ? t('account.import.wif.bip38WrongPassphrase')
          : t('account.import.wif.invalid')
      )
      return
    }
    const decryptedWif = encodeWif(
      result.privateKeyHex,
      network,
      result.compressed
    )
    if (!decryptedWif) {
      setBip38Error(t('account.import.wif.invalid'))
      return
    }
    setBip38Passphrase('')
    setRawKey(decryptedWif)
    await scanKeyBalance(result.privateKeyHex, result.compressed)
  }

  function handleQrScanned(content: DetectedContent) {
    setCameraVisible(false)
    if (content.type === 'bitcoin_wif' || content.type === 'bitcoin_bip38') {
      handleKeyChange(content.cleaned)
      return
    }
    toast.error(t('account.import.wif.invalid'))
  }

  async function handleScanPress() {
    if (!decoded.ok) {
      return
    }
    await scanKeyBalance(decoded.privateKeyHex, decoded.compressed)
  }

  async function handleBroadcastSweep() {
    if (
      !decoded.ok ||
      !destinationAccount ||
      !validFeeRate ||
      !estimate?.ok ||
      broadcasting
    ) {
      return
    }
    setBroadcasting(true)
    try {
      const result = await executeWifSweep({
        compressed: decoded.compressed,
        destinationAccount,
        feeRateSatPerVb: parsedFeeRate,
        network,
        privateKeyHex: decoded.privateKeyHex,
        server,
        utxos
      })
      clearSweepDraft()
      toast.success(
        t('account.sweep.success', {
          account: destinationAccount.name,
          amount: formatNumber(result.receiveSats)
        })
      )
      setBroadcasting(false)
      router.replace(`/signer/bitcoin/account/${destinationAccount.id}`)
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t('account.sweep.error.broadcastFailed')
      toast.error(message)
      setBroadcasting(false)
    }
  }

  function handleCancel() {
    clearSweepDraft()
    router.back()
  }

  const keyError = wifInputError(rawKey, decoded, encrypted)
  const scriptTypesFound = [...new Set(utxos.map((u) => u.scriptType))]
  const canSweep =
    decoded.ok &&
    Boolean(destinationAccount) &&
    validFeeRate &&
    Boolean(estimate?.ok) &&
    !scanning &&
    !broadcasting

  return (
    <SSMainLayout>
      <SSScreenCaptureGuard />
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('account.sweep.title')}</SSText>
          )
        }}
      />
      <ScrollView>
        <SSVStack gap="lg">
          <SSFormLayout>
            <SSFormLayout.Item>
              <SSFormLayout.Label label={t('account.sweep.inputLabel')} />
              <SSTextInput
                value={rawKey}
                onChangeText={handleKeyChange}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                status={keyError ? 'invalid' : undefined}
                error={keyError}
              />
              <SSButton
                label={t('account.import.wif.scanQr')}
                variant="outline"
                onPress={() => setCameraVisible(true)}
              />
            </SSFormLayout.Item>

            {encrypted ? (
              <SSFormLayout.Item>
                <SSFormLayout.Label
                  label={t('account.import.wif.bip38Passphrase')}
                />
                <SSText color="muted" size="sm">
                  {t('account.import.wif.bip38Detected')}
                </SSText>
                <SSTextInput
                  value={bip38Passphrase}
                  onChangeText={(text) => {
                    setBip38Passphrase(text)
                    setBip38Error('')
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  status={bip38Error ? 'invalid' : undefined}
                  error={bip38Error}
                />
                <SSButton
                  label={
                    decrypting
                      ? t('account.import.wif.bip38Unlocking')
                      : t('account.import.wif.bip38Unlock')
                  }
                  variant="secondary"
                  loading={decrypting}
                  disabled={!bip38Passphrase || decrypting}
                  onPress={handleUnlockBip38}
                />
              </SSFormLayout.Item>
            ) : null}

            {decoded.ok ? (
              <SSFormLayout.Item>
                <SSButton
                  label={
                    scanning
                      ? t('account.sweep.checkingBalance')
                      : t('account.sweep.scanKey')
                  }
                  variant="outline"
                  loading={scanning}
                  disabled={scanning}
                  onPress={handleScanPress}
                />
              </SSFormLayout.Item>
            ) : null}

            {scanError ? (
              <SSText color="muted" center>
                {scanError}
              </SSText>
            ) : null}

            {scanned && estimate && !estimate.ok ? (
              <SSText color="muted" center>
                {estimate.reason === 'empty'
                  ? t('account.sweep.error.empty')
                  : t('account.sweep.error.belowDust')}
              </SSText>
            ) : null}

            {scanned && utxos.length > 0 ? (
              <>
                <SSFormLayout.Item>
                  <SSFormLayout.Label label={t('account.sweep.destination')} />
                  {eligibleDestinations.length > 0 ? (
                    <SSButton
                      label={
                        destinationAccount?.name ??
                        t('account.sweep.destinationPlaceholder')
                      }
                      withSelect
                      onPress={() => setDestinationModalVisible(true)}
                    />
                  ) : (
                    <SSText color="muted">
                      {t('account.sweep.error.noDestination')}
                    </SSText>
                  )}
                </SSFormLayout.Item>

                <SSFormLayout.Item>
                  <SSFormLayout.Label label={t('account.sweep.feeRate')} />
                  <SSTextInput
                    value={feeRateInput}
                    onChangeText={setFeeRateInput}
                    keyboardType="numeric"
                    status={validFeeRate ? undefined : 'invalid'}
                    error={
                      validFeeRate
                        ? undefined
                        : t('account.sweep.error.invalidFeeRate')
                    }
                  />
                </SSFormLayout.Item>

                {estimate?.ok ? (
                  <SSVStack gap="xs">
                    <SSHStack justifyBetween>
                      <SSText color="muted">
                        {t('account.sweep.balanceFound')}
                      </SSText>
                      <SSText weight="medium">
                        {`${formatNumber(estimate.totalSats)} sats (${t(
                          'account.sweep.utxoCount',
                          { count: utxos.length }
                        )})`}
                      </SSText>
                    </SSHStack>
                    <SSHStack justifyBetween>
                      <SSText color="muted">{t('account.sweep.fee')}</SSText>
                      <SSText>{`${formatNumber(estimate.feeSats)} sats`}</SSText>
                    </SSHStack>
                    <SSHStack justifyBetween>
                      <SSText color="muted">
                        {t('account.sweep.receive')}
                      </SSText>
                      <SSText weight="bold">
                        {`${formatNumber(estimate.receiveSats)} sats`}
                      </SSText>
                    </SSHStack>
                    <SSText color="muted" size="xs">
                      {t('account.sweep.scriptsFound', {
                        scripts: scriptTypesFound.join(', ')
                      })}
                    </SSText>
                  </SSVStack>
                ) : null}
              </>
            ) : null}
          </SSFormLayout>

          <SSVStack gap="sm">
            {destinationAccount && estimate?.ok ? (
              <SSButton
                label={
                  broadcasting
                    ? t('account.sweep.broadcasting')
                    : t('account.sweep.sweepAction', {
                        account: destinationAccount.name
                      })
                }
                variant="secondary"
                loading={broadcasting}
                disabled={!canSweep}
                onPress={handleBroadcastSweep}
              />
            ) : null}
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              onPress={handleCancel}
            />
          </SSVStack>
        </SSVStack>
      </ScrollView>

      <SSCameraModal
        visible={cameraVisible}
        onClose={() => setCameraVisible(false)}
        onContentScanned={handleQrScanned}
        context="bitcoin"
      />

      <SSSelectModal
        visible={destinationModalVisible}
        title={t('account.sweep.destination')}
        selectedText={destinationAccount?.name ?? ''}
        onSelect={() => setDestinationModalVisible(false)}
        onCancel={() => setDestinationModalVisible(false)}
      >
        {eligibleDestinations.map((acc) => (
          <SSRadioButton
            key={acc.id}
            label={acc.name}
            selected={acc.id === destinationId}
            onPress={() => setDestinationId(acc.id)}
          />
        ))}
      </SSSelectModal>
    </SSMainLayout>
  )
}
