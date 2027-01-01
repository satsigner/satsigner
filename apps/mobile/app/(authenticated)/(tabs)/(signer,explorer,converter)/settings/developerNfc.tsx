import * as Clipboard from 'expo-clipboard'
import { Stack, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { toast } from 'sonner-native'

import { SSIconScanNFC } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSDeveloperRoute from '@/components/SSDeveloperRoute'
import SSSeparator from '@/components/SSSeparator'
import SSText from '@/components/SSText'
import {
  NFC_MAX_PAYLOAD_BYTES,
  NFC_NDEF_T4T_AID_HEX,
  NFC_SATSIGNER_AID_HEX
} from '@/constants/nfc'
import { useNFCEmitter } from '@/hooks/useNFCEmitter'
import { useNfcPulseStyle } from '@/hooks/useNfcPulseStyle'
import { useNFCReader } from '@/hooks/useNFCReader'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import type {
  NfcChunkMode,
  NfcDeviceCapabilities,
  NfcTestPresetId,
  NfcTransferStats
} from '@/types/models/Nfc'
import { NfcCancelledError } from '@/utils/nfcError'
import { getNfcDeviceCapabilities, openDeviceNfcSettings } from '@/utils/nfcHce'
import {
  encodeTransferEnvelope,
  exceedsNfcPayloadLimit,
  formatByteSize,
  getTransferProgressPercent
} from '@/utils/nfcProtocol'
import {
  buildNfcTestPreset,
  matchPresetBySha256,
  NFC_TEST_PRESET_IDS
} from '@/utils/nfcTestPayloads'

type TestRole = 'send' | 'receive'

type TransferOutcome = {
  direction: 'sent' | 'received'
  matchedPresetId: NfcTestPresetId | null
  preview: string
  stats: NfcTransferStats | null
  verified: boolean
}

const CHUNK_MODES: NfcChunkMode[] = [
  'auto',
  'short',
  'extended1k',
  'extended4k'
]

function timestampPrefix(): string {
  const now = new Date()
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  const ss = String(now.getSeconds()).padStart(2, '0')
  const ms = String(now.getMilliseconds()).padStart(3, '0')
  return `[${hh}:${mm}:${ss}.${ms}]`
}

function formatThroughput(bytesPerSec: number): string {
  if (bytesPerSec <= 0) {
    return '0 B/s'
  }
  return `${formatByteSize(bytesPerSec)}/s`
}

function buildSentOutcome(
  useCustomPayload: boolean,
  selectedPresetId: NfcTestPresetId,
  activePayloadText: string,
  stats: NfcTransferStats | undefined
): TransferOutcome {
  return {
    direction: 'sent',
    matchedPresetId: useCustomPayload ? null : selectedPresetId,
    preview: activePayloadText.slice(0, 140),
    stats: stats ?? null,
    verified: stats?.integrityVerified ?? false
  }
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function DeveloperNfcScreen() {
  const router = useRouter()
  const emitter = useNFCEmitter()
  const reader = useNFCReader()

  const [capabilities, setCapabilities] =
    useState<NfcDeviceCapabilities | null>(null)
  const [role, setRole] = useState<TestRole>('send')
  const [selectedPresetId, setSelectedPresetId] =
    useState<NfcTestPresetId>('address')
  const [customPayload, setCustomPayload] = useState('')
  const [useCustomPayload, setUseCustomPayload] = useState(false)
  const [compress, setCompress] = useState(true)
  const [sendToPhysicalTag, setSendToPhysicalTag] = useState(false)
  const [chunkMode, setChunkMode] = useState<NfcChunkMode>('auto')
  const [preferIsoDep, setPreferIsoDep] = useState(true)
  const [lastOutcome, setLastOutcome] = useState<TransferOutcome | null>(null)
  const [logLines, setLogLines] = useState<string[]>([])

  function appendLog(line: string) {
    setLogLines((prev) => [...prev.slice(-79), `${timestampPrefix()} ${line}`])
  }

  async function refreshCapabilities() {
    const caps = await getNfcDeviceCapabilities()
    setCapabilities(caps)
    appendLog(
      `Device: ${caps.manufacturer} ${caps.deviceModel} (API ${caps.androidApiLevel}) | NFC=${String(caps.hasNfcHardware)} enabled=${String(caps.isNfcEnabled)} HCE=${String(caps.hasHceFeature)} linked=${String(caps.isHceModuleLinked)} secureNfc=${String(caps.isSecureNfcEnabled)}`
    )
  }

  useEffect(() => {
    void refreshCapabilities()
  }, [])

  const activePreset = buildNfcTestPreset(selectedPresetId)
  const activePayloadText = useCustomPayload
    ? customPayload
    : activePreset.payload
  const activePayloadKind = useCustomPayload ? 'text' : activePreset.kind

  const payloadTooLarge = exceedsNfcPayloadLimit(activePayloadText)
  const previewEnvelope =
    activePayloadText.length > 0 && !payloadTooLarge
      ? encodeTransferEnvelope(activePayloadText, activePayloadKind, {
          compress
        })
      : null

  const activeProgress = role === 'send' ? emitter.progress : reader.progress
  const isBusy = emitter.isEmitting || reader.isReading
  const pulseStyle = useNfcPulseStyle(isBusy)

  async function handleStartSend() {
    if (emitter.isEmitting) {
      await emitter.cancelNFCScan()
      appendLog('Sender cancelled')
      return
    }
    if (!activePayloadText) {
      toast.error(t('nfc.error.noDataToWrite'))
      return
    }

    setLastOutcome(null)
    const mode = sendToPhysicalTag ? 'tag' : 'auto'
    appendLog(
      `Starting SEND (${mode}): preset=${useCustomPayload ? 'custom' : selectedPresetId}, raw=${formatByteSize(Buffer.byteLength(activePayloadText, 'utf8'))}, compress=${String(compress)}`
    )

    const statsRef: { value: NfcTransferStats | undefined } = {
      value: undefined
    }
    try {
      statsRef.value = await emitter.emitNFCTag(activePayloadText, {
        compress,
        kind: activePayloadKind,
        mode,
        onEvent: (event) => {
          if (event.type === 'reader_selected') {
            appendLog(
              `Reader connected (${event.protocol}), wire=${formatByteSize(event.totalBytes)}`
            )
          } else if (event.type === 'deactivated') {
            appendLog(`NFC link deactivated (${event.reason})`)
          } else if (event.type === 'transfer_complete') {
            appendLog(
              `Peer finished reading ${formatByteSize(event.bytesTransferred)} via ${event.protocol}`
            )
          }
        }
      })
    } catch (error) {
      if (error instanceof NfcCancelledError) {
        appendLog('Send cancelled by user')
        return
      }
      const message = getErrorMessage(error)
      appendLog(`SEND ERROR: ${message}`)
      toast.error(message)
      return
    }

    setLastOutcome(
      buildSentOutcome(
        useCustomPayload,
        selectedPresetId,
        activePayloadText,
        statsRef.value
      )
    )
    toast.success(t('settings.developer.nfc.sendSuccess'))
  }

  async function handleStartReceive() {
    if (reader.isReading) {
      await reader.cancelNFCScan()
      appendLog('Receiver cancelled')
      return
    }

    setLastOutcome(null)
    appendLog(
      `Starting RECEIVE: chunkMode=${chunkMode}, preferIsoDep=${String(preferIsoDep)}`
    )

    const resultRef: { value: Awaited<ReturnType<typeof reader.readNFCTag>> } =
      { value: null }
    try {
      resultRef.value = await reader.readNFCTag({
        chunkMode,
        onLog: (line) => appendLog(line),
        preferIsoDep
      })
    } catch (error) {
      if (error instanceof NfcCancelledError) {
        appendLog('Receive cancelled by user')
        return
      }
      const message = getErrorMessage(error)
      appendLog(`RECEIVE ERROR: ${message}`)
      toast.error(message)
      return
    }

    const result = resultRef.value
    if (!result?.text) {
      appendLog('RECEIVE: tag had no readable payload')
      toast.error(t('watchonly.read.nfcErrorNoData'))
      return
    }

    const matchedPresetId = matchPresetBySha256(result.stats?.sha256Hex ?? null)
    appendLog(
      `RECEIVE OK: ${formatByteSize(result.stats?.rawByteLength ?? result.text.length)}, presetMatch=${matchedPresetId ?? 'custom/other'}, verified=${String(result.stats?.integrityVerified ?? false)}`
    )
    setLastOutcome({
      direction: 'received',
      matchedPresetId,
      preview: result.text.slice(0, 140),
      stats: result.stats ?? null,
      verified: result.stats?.integrityVerified ?? false
    })
    toast.success(t('settings.developer.nfc.receiveSuccess'))
  }

  async function handleCopyLogs() {
    const header = [
      'Satsigner NFC Diagnostics Log',
      new Date().toISOString(),
      capabilities
        ? `Device: ${capabilities.manufacturer} ${capabilities.deviceModel} (API ${capabilities.androidApiLevel})`
        : 'Device: unknown',
      `AIDs: Satsigner=${NFC_SATSIGNER_AID_HEX}, NDEF=${NFC_NDEF_T4T_AID_HEX}`,
      '---'
    ]
    await Clipboard.setStringAsync([...header, ...logLines].join('\n'))
    toast.success(t('common.copiedToClipboard'))
  }

  const pct = getTransferProgressPercent(activeProgress)

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => (
            <SSText uppercase>{t('settings.developer.nfc.title')}</SSText>
          )
        }}
      />
      <SSMainLayout>
        <SSScrollView showsVerticalScrollIndicator={false}>
          <SSVStack gap="lg" style={styles.container}>
            <SSText color="muted" size="sm">
              {t('settings.developer.nfc.description')}
            </SSText>

            <SSVStack gap="xs" style={styles.card}>
              <SSText uppercase weight="medium">
                {t('settings.developer.nfc.diagnosticsTitle')}
              </SSText>
              {capabilities ? (
                <>
                  <SSText size="xs" type="mono" color="muted">
                    {`${capabilities.manufacturer} ${capabilities.deviceModel} (${capabilities.platform} API ${capabilities.androidApiLevel})`}
                  </SSText>
                  <SSText size="xs" type="mono">
                    {`NFC Hardware: ${capabilities.hasNfcHardware ? 'YES' : 'NO'} | Enabled: ${capabilities.isNfcEnabled ? 'YES' : 'NO'}`}
                  </SSText>
                  <SSText size="xs" type="mono">
                    {`Android HCE: ${capabilities.hasHceFeature ? 'SUPPORTED' : 'UNAVAILABLE'} | Native Module: ${capabilities.isHceModuleLinked ? 'LINKED' : 'MISSING'}`}
                  </SSText>
                  <SSText size="xs" type="mono" color="muted">
                    {`Secure NFC: supported=${String(capabilities.isSecureNfcSupported)} enabled=${String(capabilities.isSecureNfcEnabled)}`}
                  </SSText>
                  <SSText size="xs" type="mono" color="muted">
                    {`AIDs: ${NFC_SATSIGNER_AID_HEX} (SS-NFC v1) / ${NFC_NDEF_T4T_AID_HEX} (T4T)`}
                  </SSText>
                </>
              ) : null}
              <SSHStack gap="sm" style={styles.rowWrap}>
                <SSButton
                  label={t('settings.developer.nfc.refreshDiagnostics')}
                  variant="outline"
                  onPress={refreshCapabilities}
                />
                {capabilities &&
                capabilities.hasNfcHardware &&
                !capabilities.isNfcEnabled ? (
                  <SSButton
                    label={t('settings.developer.nfc.openNfcSettings')}
                    variant="secondary"
                    onPress={() => void openDeviceNfcSettings()}
                  />
                ) : null}
              </SSHStack>
            </SSVStack>

            <SSHStack gap="sm">
              <View style={styles.flexOne}>
                <SSButton
                  label={t('settings.developer.nfc.roleSend')}
                  variant={role === 'send' ? 'secondary' : 'outline'}
                  disabled={isBusy}
                  onPress={() => setRole('send')}
                />
              </View>
              <View style={styles.flexOne}>
                <SSButton
                  label={t('settings.developer.nfc.roleReceive')}
                  variant={role === 'receive' ? 'secondary' : 'outline'}
                  disabled={isBusy}
                  onPress={() => setRole('receive')}
                />
              </View>
            </SSHStack>

            {role === 'send' ? (
              <SSVStack gap="md">
                <SSText uppercase weight="medium">
                  {t('settings.developer.nfc.payloadSection')}
                </SSText>
                <SSVStack gap="xs">
                  {NFC_TEST_PRESET_IDS.map((presetId) => {
                    const preset = buildNfcTestPreset(presetId)
                    const selected =
                      !useCustomPayload && selectedPresetId === presetId
                    return (
                      <SSButton
                        key={presetId}
                        label={preset.label}
                        variant={selected ? 'secondary' : 'outline'}
                        disabled={isBusy}
                        onPress={() => {
                          setUseCustomPayload(false)
                          setSelectedPresetId(presetId)
                        }}
                      />
                    )
                  })}
                </SSVStack>

                <SSCheckbox
                  label={t('settings.developer.nfc.useCustomPayload')}
                  selected={useCustomPayload}
                  onPress={() => setUseCustomPayload((prev) => !prev)}
                />
                {useCustomPayload ? (
                  <TextInput
                    multiline
                    placeholder={t('settings.developer.nfc.customPlaceholder')}
                    placeholderTextColor={Colors.gray[400]}
                    style={styles.customInput}
                    value={customPayload}
                    onChangeText={setCustomPayload}
                  />
                ) : null}

                <SSCheckbox
                  label={t('settings.developer.nfc.enableCompression')}
                  selected={compress}
                  onPress={() => setCompress((prev) => !prev)}
                />
                <SSCheckbox
                  label={t('settings.developer.nfc.writePhysicalTag')}
                  selected={sendToPhysicalTag}
                  onPress={() => setSendToPhysicalTag((prev) => !prev)}
                />

                {previewEnvelope ? (
                  <SSVStack gap="xs" style={styles.card}>
                    <SSText size="xs" type="mono">
                      {`Raw: ${formatByteSize(previewEnvelope.rawByteLength)} -> Wire: ${formatByteSize(previewEnvelope.wireByteLength)} (${previewEnvelope.compressed ? 'deflate' : 'raw'})`}
                    </SSText>
                    <SSText size="xs" type="mono" color="muted">
                      {`SHA-256: ${previewEnvelope.sha256Hex.slice(0, 24)}...`}
                    </SSText>
                  </SSVStack>
                ) : null}
                {payloadTooLarge ? (
                  <SSText size="xs" color="muted">
                    {t('settings.developer.nfc.payloadTooLarge', {
                      limit: formatByteSize(NFC_MAX_PAYLOAD_BYTES)
                    })}
                  </SSText>
                ) : null}

                <SSButton
                  label={
                    emitter.isEmitting
                      ? t('settings.developer.nfc.stopSending')
                      : t('settings.developer.nfc.startSending')
                  }
                  variant={emitter.isEmitting ? 'danger' : 'default'}
                  disabled={payloadTooLarge && !emitter.isEmitting}
                  onPress={handleStartSend}
                />
              </SSVStack>
            ) : (
              <SSVStack gap="md">
                <SSText uppercase weight="medium">
                  {t('settings.developer.nfc.receiverOptions')}
                </SSText>
                <SSCheckbox
                  label={t('settings.developer.nfc.preferIsoDep')}
                  selected={preferIsoDep}
                  onPress={() => setPreferIsoDep((prev) => !prev)}
                />
                <SSText color="muted" size="xs">
                  {t('settings.developer.nfc.chunkModeLabel')}
                </SSText>
                <SSHStack gap="xs" style={styles.rowWrap}>
                  {CHUNK_MODES.map((mode) => (
                    <SSButton
                      key={mode}
                      label={mode}
                      variant={chunkMode === mode ? 'secondary' : 'outline'}
                      disabled={isBusy}
                      onPress={() => setChunkMode(mode)}
                    />
                  ))}
                </SSHStack>

                <SSButton
                  label={
                    reader.isReading
                      ? t('settings.developer.nfc.stopReceiving')
                      : t('settings.developer.nfc.startReceiving')
                  }
                  variant={reader.isReading ? 'danger' : 'default'}
                  onPress={handleStartReceive}
                />
              </SSVStack>
            )}

            {isBusy ? (
              <SSVStack itemsCenter gap="sm">
                <Animated.View style={pulseStyle}>
                  <SSVStack itemsCenter gap="sm">
                    <SSIconScanNFC height={34} width={30} />
                    <SSText uppercase size="xs" weight="medium">
                      {role === 'send'
                        ? t('nfc.button.writing')
                        : t('watchonly.read.scanning')}
                    </SSText>
                  </SSVStack>
                </Animated.View>
              </SSVStack>
            ) : null}

            {activeProgress ? (
              <SSVStack gap="xs" style={styles.card}>
                <SSText size="sm" weight="medium">
                  {`${pct}% — ${formatByteSize(activeProgress.bytesTransferred)} / ${formatByteSize(activeProgress.totalBytes)}`}
                </SSText>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${pct}%` }]} />
                </View>
                <SSText size="xs" type="mono" color="muted">
                  {`Protocol: ${activeProgress.protocol} | Chunks: ${activeProgress.chunkIndex} | Elapsed: ${activeProgress.elapsedMs}ms`}
                </SSText>
              </SSVStack>
            ) : null}

            {lastOutcome ? (
              <SSVStack gap="xs" style={styles.card}>
                <SSText uppercase weight="medium">
                  {lastOutcome.direction === 'sent'
                    ? t('settings.developer.nfc.lastSentTitle')
                    : t('settings.developer.nfc.lastReceivedTitle')}
                </SSText>
                <SSText size="xs" type="mono">
                  {`Integrity: ${lastOutcome.verified ? 'SHA-256 MATCHED' : 'UNVERIFIED (raw NDEF)'}`}
                </SSText>
                {lastOutcome.matchedPresetId ? (
                  <SSText size="xs" type="mono">
                    {`Matched Preset: ${lastOutcome.matchedPresetId}`}
                  </SSText>
                ) : null}
                {lastOutcome.stats ? (
                  <>
                    <SSText size="xs" type="mono">
                      {`Protocol: ${lastOutcome.stats.protocol} | Compressed: ${String(lastOutcome.stats.compressed)}`}
                    </SSText>
                    <SSText size="xs" type="mono">
                      {`Size: ${formatByteSize(lastOutcome.stats.rawByteLength)} raw / ${formatByteSize(lastOutcome.stats.wireByteLength)} wire`}
                    </SSText>
                    <SSText size="xs" type="mono">
                      {`Speed: ${formatThroughput(lastOutcome.stats.throughputBytesPerSec)} in ${lastOutcome.stats.elapsedMs}ms (${lastOutcome.stats.chunkCount} chunks @ ${lastOutcome.stats.chunkSize}B)`}
                    </SSText>
                    {lastOutcome.stats.maxTransceiveLength !== null ? (
                      <SSText size="xs" type="mono" color="muted">
                        {`Controller maxTransceiveLength: ${lastOutcome.stats.maxTransceiveLength} B`}
                      </SSText>
                    ) : null}
                  </>
                ) : null}
                <SSText size="xs" type="mono" color="muted" numberOfLines={3}>
                  {lastOutcome.preview}
                </SSText>
              </SSVStack>
            ) : null}

            <SSSeparator color="gradient" />

            <SSVStack gap="sm">
              <SSText uppercase weight="medium">
                {t('settings.developer.nfc.logTitle')}
              </SSText>
              {logLines.length > 0 ? (
                <SSVStack gap="xs" style={styles.card}>
                  {logLines.map((line, index) => (
                    <SSText
                      key={`${index}-${line}`}
                      color="muted"
                      size="xs"
                      type="mono"
                    >
                      {line}
                    </SSText>
                  ))}
                </SSVStack>
              ) : (
                <SSText color="muted" size="xs">
                  {t('settings.developer.nfc.logEmpty')}
                </SSText>
              )}
              <SSHStack gap="sm">
                <View style={styles.flexOne}>
                  <SSButton
                    label={t('settings.developer.diagnosis.copyLog')}
                    variant="outline"
                    disabled={logLines.length === 0}
                    onPress={handleCopyLogs}
                  />
                </View>
                <View style={styles.flexOne}>
                  <SSButton
                    label={t('settings.developer.nfc.clearLog')}
                    variant="outline"
                    disabled={logLines.length === 0}
                    onPress={() => setLogLines([])}
                  />
                </View>
              </SSHStack>
            </SSVStack>

            <SSButton
              label={t('common.back')}
              variant="outline"
              onPress={() => router.back()}
            />
          </SSVStack>
        </SSScrollView>
      </SSMainLayout>
    </>
  )
}

export default function DeveloperNfc() {
  return (
    <SSDeveloperRoute>
      <DeveloperNfcScreen />
    </SSDeveloperRoute>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.gray[950],
    borderColor: Colors.gray[800],
    borderRadius: 6,
    borderWidth: 1,
    padding: 12
  },
  container: {
    paddingBottom: 32
  },
  customInput: {
    borderColor: Colors.gray[600],
    borderRadius: 4,
    borderWidth: 1,
    color: Colors.white,
    fontFamily: Typography.geistMonoRegular,
    minHeight: 80,
    padding: 10,
    textAlignVertical: 'top'
  },
  flexOne: {
    flex: 1
  },
  progressFill: {
    backgroundColor: Colors.white,
    borderRadius: 4,
    height: '100%'
  },
  progressTrack: {
    backgroundColor: Colors.gray[800],
    borderRadius: 4,
    height: 8,
    overflow: 'hidden',
    width: '100%'
  },
  rowWrap: {
    flexWrap: 'wrap'
  }
})
