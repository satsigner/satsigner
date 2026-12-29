import { Stack, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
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
import { SERVER_SETTINGS_ROUTE } from '@/constants/routes'
import {
  MIN_SWEEP_FEE_RATE,
  SWEEP_FALLBACK_FEE_RATE
} from '@/constants/wifSweep'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useSelectModalDraft } from '@/hooks/useSelectModalDraft'
import SSFormLayout from '@/layouts/SSFormLayout'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { executeWifSweep, scanSweepKey } from '@/services/wifSweep'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { useWifSweepDraftStore } from '@/store/wifSweepDraft'
import type { Bip38UnlockedWif } from '@/types/bips/38'
import type {
  SweepKeyScan,
  WifSweepRequest,
  WifSweepResult
} from '@/types/models/WifSweep'
import { getArkSweepDestinations } from '@/utils/arkOnchainSweep'
import { isBip38 } from '@/utils/bip38'
import type { DetectedContent } from '@/utils/contentDetector'
import { cleanDecimalInput } from '@/utils/decimalInput'
import { formatMaskedNumber, formatMaskedSats } from '@/utils/format'
import {
  decodeWif,
  privateKeyFromScan,
  requireDecodedWif,
  wifInputError
} from '@/utils/wif'
import {
  buildWifSweepRequest,
  computeSweepEstimate,
  isValidSweepFeeRate,
  sweepOutputVbytesForScript
} from '@/utils/wifSweep'

export default function SweepPrivateKey() {
  const router = useRouter()
  const { privacyMode } = useDisplayPreferences()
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

  const destinationPicker = useSelectModalDraft(defaultDestinationId)
  const [feeRateInput, setFeeRateInput] = useState(() =>
    String(
      Math.max(
        MIN_SWEEP_FEE_RATE,
        Math.ceil(nextBlockFee ?? SWEEP_FALLBACK_FEE_RATE)
      )
    )
  )

  const [scanning, setScanning] = useState(false)
  const [keyScan, setKeyScan] = useState<SweepKeyScan>()
  const latestScanId = useRef(0)
  const [broadcasting, setBroadcasting] = useState(false)

  const encrypted = isBip38(rawKey)
  const decoded = decodeWif(rawKey, network)
  const currentScan =
    decoded.ok &&
    keyScan?.privateKeyHex === decoded.privateKeyHex &&
    keyScan.compressed === decoded.compressed
      ? keyScan
      : undefined
  const scanError = currentScan?.error ?? ''
  const scanned = currentScan !== undefined && !scanError
  const utxos = currentScan?.utxos ?? []
  const destinationAccount = eligibleDestinations.find(
    (acc) => acc.id === destinationPicker.value
  )
  const draftDestinationName =
    eligibleDestinations.find((acc) => acc.id === destinationPicker.draft)
      ?.name ?? ''
  const parsedFeeRate = Number(feeRateInput)
  const validFeeRate = isValidSweepFeeRate(parsedFeeRate)

  const estimate =
    scanned && validFeeRate && decoded.ok
      ? computeSweepEstimate({
          compressed: decoded.compressed,
          feeRateSatPerVb: parsedFeeRate,
          outputVbytes: sweepOutputVbytesForScript(
            destinationAccount?.keys[0]?.scriptVersion
          ),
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

  // A BIP38 unlock can start a scan while another runs: only the latest lands.
  async function scanKeyBalance(privateKeyHex: string, compressed: boolean) {
    latestScanId.current += 1
    const scanId = latestScanId.current
    setScanning(true)
    setKeyScan(undefined)
    const scan = await scanSweepKey({
      compressed,
      network,
      privateKeyHex,
      server
    })
    if (scanId !== latestScanId.current) {
      return
    }
    setKeyScan(scan)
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
    try {
      setRawKey(privateKeyFromScan(content))
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t('account.import.wif.invalid')
      )
    }
  }

  async function handleScanPress() {
    try {
      const { privateKeyHex, compressed } = requireDecodedWif(decoded)
      await scanKeyBalance(privateKeyHex, compressed)
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t('account.sweep.error.scanFailed')
      )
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
        amount: formatMaskedNumber(receiveSats, privacyMode)
      })
    )
    setBroadcasting(false)
    router.replace(`/signer/bitcoin/account/${sweptTo.id}`)
  }

  async function handleBroadcastSweep() {
    try {
      const request = buildWifSweepRequest({
        decoded,
        destinationAccount,
        feeRateSatPerVb: parsedFeeRate,
        network,
        server,
        utxos
      })
      setBroadcasting(true)
      const result = await executeWifSweep(request)
      handleSweepSucceeded(request, result)
    } catch (error) {
      setBroadcasting(false)
      toast.error(
        error instanceof Error
          ? error.message
          : t('account.sweep.error.broadcastFailed')
      )
    }
  }

  function handleFeeRateChange(text: string) {
    setFeeRateInput(cleanDecimalInput(text))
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
              <SSVStack gap="sm">
                <SSText color="muted" center>
                  {scanError}
                </SSText>
                <SSButton
                  label={t(
                    'settings.network.server.publicWarning.changeServer'
                  )}
                  variant="outline"
                  onPress={() => router.navigate(SERVER_SETTINGS_ROUTE)}
                />
              </SSVStack>
            ) : null}

            {scanned && utxos.length === 0 ? (
              <SSText color="muted" center>
                {t('account.sweep.error.empty')}
              </SSText>
            ) : null}

            {estimate?.ok === false && estimate.reason === 'belowDust' ? (
              <SSText color="muted" center>
                {t('account.sweep.error.belowDust')}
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
                      onPress={destinationPicker.open}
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
                    onChangeText={handleFeeRateChange}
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
                        {`${formatMaskedSats(estimate.totalSats, privacyMode)} (${t(
                          'account.sweep.utxoCount',
                          { count: utxos.length }
                        )})`}
                      </SSText>
                    </SSHStack>
                    <SSHStack justifyBetween>
                      <SSText color="muted">{t('account.sweep.fee')}</SSText>
                      <SSText>
                        {formatMaskedSats(estimate.feeSats, privacyMode)}
                      </SSText>
                    </SSHStack>
                    <SSHStack justifyBetween>
                      <SSText color="muted">
                        {t('account.sweep.receive')}
                      </SSText>
                      <SSText weight="bold">
                        {formatMaskedSats(estimate.receiveSats, privacyMode)}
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
              disabled={broadcasting}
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
        visible={destinationPicker.visible}
        title={t('account.sweep.destination')}
        selectedText={draftDestinationName}
        onSelect={destinationPicker.select}
        onCancel={destinationPicker.cancel}
      >
        {eligibleDestinations.map((acc) => (
          <SSRadioButton
            key={acc.id}
            label={acc.name}
            selected={acc.id === destinationPicker.draft}
            onPress={() => destinationPicker.setDraft(acc.id)}
          />
        ))}
      </SSSelectModal>
    </SSMainLayout>
  )
}
