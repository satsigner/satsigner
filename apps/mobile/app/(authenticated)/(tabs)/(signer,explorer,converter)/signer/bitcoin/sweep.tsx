import { Stack, useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import SSBip38Unlock from '@/components/SSBip38Unlock'
import SSButton from '@/components/SSButton'
import SSCameraModal from '@/components/SSCameraModal'
import SSRadioButton from '@/components/SSRadioButton'
import SSScreenCaptureGuard from '@/components/SSScreenCaptureGuard'
import SSSelectModal from '@/components/SSSelectModal'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import {
  MIN_SWEEP_FEE_RATE,
  SWEEP_FALLBACK_FEE_RATE,
  SWEEP_PREVIEW_ADDRESS_MAINNET,
  SWEEP_PREVIEW_ADDRESS_TESTNET
} from '@/constants/wifSweep'
import SSFormLayout from '@/layouts/SSFormLayout'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { discoverSweepUtxos, executeWifSweep } from '@/services/wifSweep'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { useWifSweepDraftStore } from '@/store/wifSweepDraft'
import type { Bip38UnlockedWif } from '@/types/bips/38'
import type {
  SweepUtxo,
  WifSweepRequest,
  WifSweepResult
} from '@/types/models/WifSweep'
import { getArkSweepDestinations } from '@/utils/arkOnchainSweep'
import { isBip38 } from '@/utils/bip38'
import type { DetectedContent } from '@/utils/contentDetector'
import { formatNumber } from '@/utils/format'
import { decodeWif, wifInputError } from '@/utils/wif'
import { computeSweepEstimate } from '@/utils/wifSweep'

type KeyScan = {
  privateKeyHex: string
  utxos: SweepUtxo[]
  error: string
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
  const [cameraVisible, setCameraVisible] = useState(false)

  const [destinationId, setDestinationId] = useState(defaultDestinationId)
  const [destinationModalVisible, setDestinationModalVisible] = useState(false)
  const [feeRateInput, setFeeRateInput] = useState(() =>
    String(
      Math.max(
        MIN_SWEEP_FEE_RATE,
        Math.ceil(nextBlockFee ?? SWEEP_FALLBACK_FEE_RATE)
      )
    )
  )

  const [scanning, setScanning] = useState(false)
  const [keyScan, setKeyScan] = useState<KeyScan>()
  const [broadcasting, setBroadcasting] = useState(false)

  const encrypted = isBip38(rawKey)
  const decoded = decodeWif(rawKey, network)
  const currentScan =
    decoded.ok && keyScan?.privateKeyHex === decoded.privateKeyHex
      ? keyScan
      : undefined
  const scanError = currentScan?.error ?? ''
  const scanned = currentScan !== undefined && !scanError
  const utxos = currentScan?.utxos ?? []
  const destinationAccount = eligibleDestinations.find(
    (acc) => acc.id === destinationId
  )
  const parsedFeeRate = Number(feeRateInput)
  const validFeeRate =
    Number.isFinite(parsedFeeRate) && parsedFeeRate >= MIN_SWEEP_FEE_RATE

  const previewAddress =
    network === 'bitcoin'
      ? SWEEP_PREVIEW_ADDRESS_MAINNET
      : SWEEP_PREVIEW_ADDRESS_TESTNET

  const estimate =
    scanned && validFeeRate && decoded.ok
      ? computeSweepEstimate({
          compressed: decoded.compressed,
          destinationAddress: previewAddress,
          feeRateSatPerVb: parsedFeeRate,
          network,
          utxos
        })
      : undefined
  const canSweep =
    decoded.ok &&
    Boolean(destinationAccount) &&
    validFeeRate &&
    Boolean(estimate?.ok) &&
    !scanning &&
    !broadcasting

  async function scanKeyBalance(privateKeyHex: string, compressed: boolean) {
    setScanning(true)
    setKeyScan(undefined)
    try {
      const found = await discoverSweepUtxos({
        compressed,
        network,
        privateKeyHex,
        server
      })
      setKeyScan({ error: '', privateKeyHex, utxos: found })
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t('account.sweep.error.scanFailed')
      setKeyScan({ error: message, privateKeyHex, utxos: [] })
    }
    setScanning(false)
  }

  async function handleBip38Unlocked({
    wif,
    privateKeyHex,
    compressed
  }: Bip38UnlockedWif) {
    setRawKey(wif)
    await scanKeyBalance(privateKeyHex, compressed)
  }

  function handleQrScanned(content: DetectedContent) {
    setCameraVisible(false)
    if (content.type === 'bitcoin_wif' || content.type === 'bitcoin_bip38') {
      setRawKey(content.cleaned)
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

  function sweepRequest(): WifSweepRequest | undefined {
    if (!canSweep || !decoded.ok || !destinationAccount) {
      return undefined
    }
    return {
      compressed: decoded.compressed,
      destinationAccount,
      feeRateSatPerVb: parsedFeeRate,
      network,
      privateKeyHex: decoded.privateKeyHex,
      server,
      utxos
    }
  }

  function handleSweepSucceeded(
    { destinationAccount: sweptTo }: WifSweepRequest,
    { receiveSats }: WifSweepResult
  ) {
    clearSweepDraft()
    toast.success(
      t('account.sweep.success', {
        account: sweptTo.name,
        amount: formatNumber(receiveSats)
      })
    )
    setBroadcasting(false)
    router.replace(`/signer/bitcoin/account/${sweptTo.id}`)
  }

  async function handleBroadcastSweep() {
    const request = sweepRequest()
    if (!request) {
      return
    }
    setBroadcasting(true)
    try {
      const result = await executeWifSweep(request)
      handleSweepSucceeded(request, result)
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
                onChangeText={setRawKey}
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
              <SSBip38Unlock
                key={rawKey}
                encryptedKey={rawKey}
                network={network}
                onUnlock={handleBip38Unlocked}
              />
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
