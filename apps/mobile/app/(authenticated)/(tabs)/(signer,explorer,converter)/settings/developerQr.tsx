import { Slider } from '@miblanchard/react-native-slider'
import { useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { Stack } from 'expo-router'
import { useRef, useState } from 'react'
import {
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View
} from 'react-native'
import { toast } from 'sonner-native'

import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSDeveloperRoute from '@/components/SSDeveloperRoute'
import SSQRCode from '@/components/SSQRCode'
import type { QRErrorCorrectionLevel } from '@/components/SSQRCode'
import SSQrScanner from '@/components/SSQrScanner'
import type { QrScannerMetrics } from '@/components/SSQrScanner'
import SSSeparator from '@/components/SSSeparator'
import SSText from '@/components/SSText'
import { BYTES_PER_KIB } from '@/constants/format'
import {
  ANIMATED_QR_DEFAULT_ECL,
  QR_BENCHMARK_FPS_DEFAULT,
  QR_BENCHMARK_FPS_MAX,
  QR_BENCHMARK_FPS_MIN,
  QR_BENCHMARK_FRAGMENT_DEFAULT,
  QR_BENCHMARK_FRAGMENT_MAX,
  QR_BENCHMARK_FRAGMENT_MIN
} from '@/constants/qr'
import { useAnimatedQrFrameCycle } from '@/hooks/useAnimatedQrFrameCycle'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import { formatBytes } from '@/utils/format'
import {
  buildQrTestPreset,
  matchQrPresetBySha256,
  QR_TEST_PRESET_IDS
} from '@/utils/qrTestPayloads'
import type { QrTestPresetId } from '@/utils/qrTestPayloads'
import {
  computePayloadSha256,
  createQrEncoderSession,
  createQrStreamReceiver
} from '@/utils/qrTransfer'
import type {
  QrEncoderSession,
  QrStreamReceiver,
  QrStreamSnapshot,
  QrTransferProtocol,
  QrTransferResult
} from '@/utils/qrTransfer'

type TestRole = 'send' | 'receive'

type ProtocolOption = {
  id: QrTransferProtocol
  label: string
}

const PROTOCOL_OPTIONS: ProtocolOption[] = [
  { id: 'ur-deflate', label: 'UR + Zlib' },
  { id: 'ur', label: 'UR' },
  { id: 'bbqr', label: 'BBQR' },
  { id: 'raw', label: 'RAW' }
]

const ECL_OPTIONS: QRErrorCorrectionLevel[] = ['L', 'M', 'Q', 'H']

const FRAGMENT_STEP = 20
const CAMERA_PREVIEW_MAX_SIZE = 360
const QR_DISPLAY_PADDING = 10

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
  return `${formatBytes(bytesPerSec, BYTES_PER_KIB)}/s`
}

function DeveloperQrScreen() {
  const { width: screenWidth } = useWindowDimensions()
  const [permission, requestPermission] = useCameraPermissions()

  const [role, setRole] = useState<TestRole>('send')
  const [selectedPresetId, setSelectedPresetId] =
    useState<QrTestPresetId>('psbtLarge')
  const [customPayload, setCustomPayload] = useState('')
  const [useCustomPayload, setUseCustomPayload] = useState(false)
  const [protocol, setProtocol] = useState<QrTransferProtocol>('ur-deflate')
  const [fragmentSize, setFragmentSize] = useState(
    QR_BENCHMARK_FRAGMENT_DEFAULT
  )
  const [fps, setFps] = useState(QR_BENCHMARK_FPS_DEFAULT)
  const [ecl, setEcl] = useState<QRErrorCorrectionLevel>(
    ANIMATED_QR_DEFAULT_ECL
  )
  const [isEmitting, setIsEmitting] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [currentFrame, setCurrentFrame] = useState('')
  const [framesEmitted, setFramesEmitted] = useState(0)
  const [encoderMeta, setEncoderMeta] = useState<{
    compressedByteLength: number | null
    estimatedFrameChars: number
    isMultiPart: boolean
    rawByteLength: number
    sha256Hex: string
    totalLinearParts: number
  } | null>(null)

  const [isScanning, setIsScanning] = useState(false)
  const [zoom, setZoom] = useState(0)
  const [torch, setTorch] = useState(false)
  const [scannerMetrics, setScannerMetrics] = useState<QrScannerMetrics | null>(
    null
  )
  const [snapshot, setSnapshot] = useState<QrStreamSnapshot | null>(null)
  const [lastResult, setLastResult] = useState<QrTransferResult | null>(null)
  const [matchedPresetId, setMatchedPresetId] = useState<QrTestPresetId | null>(
    null
  )
  const [logLines, setLogLines] = useState<string[]>([])

  const encoderRef = useRef<QrEncoderSession | null>(null)
  const receiverRef = useRef<QrStreamReceiver | null>(null)
  const lastFrameRef = useRef<string | null>(null)

  function appendLog(line: string) {
    setLogLines((prev) => [...prev.slice(-79), `${timestampPrefix()} ${line}`])
  }

  const activePreset = buildQrTestPreset(selectedPresetId)
  const activePayloadText = useCustomPayload
    ? customPayload
    : activePreset.payload

  const qrSize = Math.min(screenWidth - 48, 340)
  const cameraSize = Math.min(screenWidth - 48, CAMERA_PREVIEW_MAX_SIZE)

  function stopSending() {
    setIsEmitting(false)
    setIsPaused(false)
    encoderRef.current = null
    setCurrentFrame('')
    setFramesEmitted(0)
    setEncoderMeta(null)
  }

  function handleStartSend() {
    if (isEmitting) {
      stopSending()
      appendLog('Sender stopped')
      return
    }
    if (!activePayloadText) {
      toast.error(t('settings.developer.qr.emptyPayload'))
      return
    }

    const presetLabel = useCustomPayload ? 'custom' : selectedPresetId
    try {
      const session = createQrEncoderSession(
        activePayloadText,
        protocol,
        fragmentSize
      )
      encoderRef.current = session
      const first = session.nextFrame()
      setCurrentFrame(first)
      setFramesEmitted(1)
      setEncoderMeta({
        compressedByteLength: session.compressedByteLength,
        estimatedFrameChars: session.estimatedFrameChars,
        isMultiPart: session.isMultiPart,
        rawByteLength: session.rawByteLength,
        sha256Hex: session.sha256Hex,
        totalLinearParts: session.totalLinearParts
      })
      setIsPaused(false)
      setIsEmitting(true)
      appendLog(
        `SEND start: preset=${presetLabel} proto=${protocol} raw=${formatBytes(session.rawByteLength, BYTES_PER_KIB)} parts=${session.totalLinearParts} chars/frame~${session.estimatedFrameChars} fps=${fps} ecl=${ecl}`
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      appendLog(`SEND ERROR: ${message}`)
      toast.error(message)
    }
  }

  function advanceSenderFrame() {
    if (!encoderRef.current) {
      return
    }
    const next = encoderRef.current.nextFrame()
    setCurrentFrame(next)
    setFramesEmitted((prev) => prev + 1)
  }

  useAnimatedQrFrameCycle(
    advanceSenderFrame,
    Math.round(1000 / Math.max(1, fps)),
    isEmitting && !isPaused && Boolean(encoderMeta?.isMultiPart)
  )

  function handleStartReceive() {
    if (isScanning) {
      setIsScanning(false)
      appendLog('Receiver stopped')
      return
    }
    if (!permission?.granted) {
      void requestPermission()
      return
    }
    receiverRef.current = createQrStreamReceiver()
    lastFrameRef.current = null
    setSnapshot(null)
    setLastResult(null)
    setMatchedPresetId(null)
    setScannerMetrics(null)
    setIsScanning(true)
    appendLog('RECEIVE start: waiting for animated QR stream')
  }

  function handleResetReceiver() {
    receiverRef.current = createQrStreamReceiver()
    lastFrameRef.current = null
    setSnapshot(null)
    setLastResult(null)
    setMatchedPresetId(null)
    appendLog('Receiver reset')
  }

  function handleCodeScanned(payload: string) {
    if (!isScanning || !receiverRef.current) {
      return
    }
    if (payload === lastFrameRef.current) {
      return
    }
    lastFrameRef.current = payload

    const nextSnapshot = receiverRef.current.feed(payload)
    setSnapshot(nextSnapshot)

    if (nextSnapshot.status === 'complete') {
      const result = receiverRef.current.result()
      setIsScanning(false)
      if (result) {
        const matched = matchQrPresetBySha256(result.sha256Hex)
        setLastResult(result)
        setMatchedPresetId(matched)
        appendLog(
          `RECEIVE COMPLETE: proto=${result.protocol} raw=${formatBytes(result.rawByteLength, BYTES_PER_KIB)} elapsed=${(result.elapsedMs / 1000).toFixed(2)}s rate=${formatThroughput(result.bytesPerSecond)} fps=${result.framesPerSecond.toFixed(1)} parts=${result.uniqueParts}/${result.totalParts} parity=${result.fountainPartsReceived} preset=${matched ?? 'custom'} sha256=${result.sha256Hex.slice(0, 12)}`
        )
        toast.success(
          t(
            matched
              ? 'settings.developer.qr.receiveSuccess'
              : 'settings.developer.qr.receiveComplete'
          )
        )
      }
    } else if (nextSnapshot.status === 'error') {
      setIsScanning(false)
      appendLog('RECEIVE ERROR: failed to reassemble frames')
      toast.error(t('camera.error.assembleFailed'))
    }
  }

  async function handleCopyLogs() {
    const header = [
      'Satsigner Animated QR Diagnostics Log',
      new Date().toISOString(),
      `Platform: ${Platform.OS} ${String(Platform.Version)}`,
      `Scanner: ${Platform.OS === 'android' ? 'ss-qr-scanner (CameraX 1080p + zxing-cpp two-pass)' : 'expo-camera (AVFoundation)'}`,
      '---'
    ]
    await Clipboard.setStringAsync([...header, ...logLines].join('\n'))
    toast.success(t('common.copiedToClipboard'))
  }

  const activeSha256Preview = activePayloadText
    ? computePayloadSha256(activePayloadText).slice(0, 16)
    : '—'
  const progressPct = snapshot ? Math.round(snapshot.progress * 100) : 0

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => (
            <SSText uppercase>{t('settings.developer.qr.title')}</SSText>
          )
        }}
      />
      <SSMainLayout>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <SSVStack gap="lg" style={styles.container}>
            <SSText color="muted" size="sm">
              {t('settings.developer.qr.description')}
            </SSText>

            <SSVStack gap="xs" style={styles.card}>
              <SSText uppercase weight="medium">
                {t('settings.developer.qr.diagnosticsTitle')}
              </SSText>
              <SSText size="xs" type="mono" color="muted">
                {`Platform: ${Platform.OS} ${String(Platform.Version)}`}
              </SSText>
              <SSText size="xs" type="mono">
                {`Scanner: ${Platform.OS === 'android' ? 'ss-qr-scanner (CameraX 1080p + zxing-cpp 2-pass)' : 'expo-camera (AVFoundation)'}`}
              </SSText>
              <SSText size="xs" type="mono" color="muted">
                {`Camera permission: ${permission?.granted ? 'GRANTED' : 'NOT GRANTED'}`}
              </SSText>
              {scannerMetrics ? (
                <SSText size="xs" type="mono">
                  {`Native decode: ${scannerMetrics.width}×${scannerMetrics.height} | avg ${scannerMetrics.avgDecodeMs.toFixed(1)} ms | last ${scannerMetrics.lastDecodeMs} ms | hit ${scannerMetrics.framesDecoded}/${scannerMetrics.framesAnalyzed}`}
                </SSText>
              ) : null}
            </SSVStack>

            <SSHStack gap="sm">
              <View style={styles.flexOne}>
                <SSButton
                  label={t('settings.developer.qr.roleSend')}
                  variant={role === 'send' ? 'secondary' : 'outline'}
                  disabled={isEmitting || isScanning}
                  onPress={() => setRole('send')}
                />
              </View>
              <View style={styles.flexOne}>
                <SSButton
                  label={t('settings.developer.qr.roleReceive')}
                  variant={role === 'receive' ? 'secondary' : 'outline'}
                  disabled={isEmitting || isScanning}
                  onPress={() => setRole('receive')}
                />
              </View>
            </SSHStack>

            {role === 'send' ? (
              <SSVStack gap="md">
                {isEmitting && currentFrame ? (
                  <SSVStack gap="sm" itemsCenter style={styles.qrCard}>
                    <View
                      style={[
                        styles.qrFrame,
                        { width: qrSize + QR_DISPLAY_PADDING * 2 }
                      ]}
                    >
                      <SSQRCode
                        value={currentFrame}
                        size={qrSize}
                        ecl={ecl}
                        color={Colors.black}
                        backgroundColor={Colors.white}
                      />
                    </View>
                    {encoderMeta ? (
                      <SSVStack gap="xxs" itemsCenter>
                        <SSText size="sm" type="mono" color="white" center>
                          {`Frame #${framesEmitted} · ${encoderMeta.totalLinearParts} linear parts · ${fps} FPS · ECL ${ecl}`}
                        </SSText>
                        <SSText size="xs" type="mono" color="muted" center>
                          {`Raw ${formatBytes(encoderMeta.rawByteLength, BYTES_PER_KIB)}${encoderMeta.compressedByteLength ? ` → Zlib ${formatBytes(encoderMeta.compressedByteLength, BYTES_PER_KIB)}` : ''} · ~${encoderMeta.estimatedFrameChars} chars/QR`}
                        </SSText>
                        <SSText size="xs" type="mono" color="muted" center>
                          {`SHA-256: ${encoderMeta.sha256Hex.slice(0, 16)}…`}
                        </SSText>
                      </SSVStack>
                    ) : null}
                    <SSHStack gap="sm" style={styles.fullWidth}>
                      <View style={styles.flexOne}>
                        <SSButton
                          label={
                            isPaused
                              ? t('settings.developer.qr.resume')
                              : t('settings.developer.qr.pause')
                          }
                          variant="outline"
                          onPress={() => setIsPaused((prev) => !prev)}
                        />
                      </View>
                      <View style={styles.flexOne}>
                        <SSButton
                          label={t('settings.developer.qr.stopSend')}
                          variant="danger"
                          onPress={handleStartSend}
                        />
                      </View>
                    </SSHStack>
                  </SSVStack>
                ) : null}

                <SSVStack gap="xs">
                  <SSText uppercase weight="medium">
                    {t('settings.developer.qr.protocolSection')}
                  </SSText>
                  <SSHStack gap="xs" style={styles.rowWrap}>
                    {PROTOCOL_OPTIONS.map((option) => (
                      <View key={option.id} style={styles.flexOne}>
                        <SSButton
                          label={option.label}
                          variant={
                            protocol === option.id ? 'secondary' : 'outline'
                          }
                          disabled={isEmitting}
                          onPress={() => setProtocol(option.id)}
                        />
                      </View>
                    ))}
                  </SSHStack>
                </SSVStack>

                <SSVStack gap="xs" style={styles.card}>
                  <SSText size="xs" type="mono">
                    {`Speed: ${fps} FPS (${Math.round(1000 / fps)} ms/frame)`}
                  </SSText>
                  <Slider
                    minimumValue={QR_BENCHMARK_FPS_MIN}
                    maximumValue={QR_BENCHMARK_FPS_MAX}
                    step={1}
                    value={fps}
                    onValueChange={(v) => setFps(Math.round(v[0]))}
                    minimumTrackTintColor={Colors.white}
                    maximumTrackTintColor={Colors.gray[700]}
                    thumbTintColor={Colors.white}
                  />
                  <SSText size="xs" type="mono">
                    {`Fragment size: ${fragmentSize} bytes`}
                  </SSText>
                  <Slider
                    minimumValue={QR_BENCHMARK_FRAGMENT_MIN}
                    maximumValue={QR_BENCHMARK_FRAGMENT_MAX}
                    step={FRAGMENT_STEP}
                    disabled={isEmitting}
                    value={fragmentSize}
                    onValueChange={(v) => setFragmentSize(Math.round(v[0]))}
                    minimumTrackTintColor={Colors.white}
                    maximumTrackTintColor={Colors.gray[700]}
                    thumbTintColor={Colors.white}
                  />
                  <SSText size="xs" type="mono">
                    {`Error correction: ${ecl}`}
                  </SSText>
                  <SSHStack gap="xs">
                    {ECL_OPTIONS.map((level) => (
                      <View key={level} style={styles.flexOne}>
                        <SSButton
                          label={level}
                          variant={ecl === level ? 'secondary' : 'outline'}
                          onPress={() => setEcl(level)}
                        />
                      </View>
                    ))}
                  </SSHStack>
                </SSVStack>

                <SSVStack gap="xs">
                  <SSText uppercase weight="medium">
                    {t('settings.developer.qr.payloadSection')}
                  </SSText>
                  {QR_TEST_PRESET_IDS.map((presetId) => {
                    const preset = buildQrTestPreset(presetId)
                    const selected =
                      !useCustomPayload && selectedPresetId === presetId
                    return (
                      <SSButton
                        key={presetId}
                        label={preset.label}
                        variant={selected ? 'secondary' : 'outline'}
                        disabled={isEmitting}
                        onPress={() => {
                          setUseCustomPayload(false)
                          setSelectedPresetId(presetId)
                        }}
                      />
                    )
                  })}
                </SSVStack>

                <SSCheckbox
                  label={t('settings.developer.qr.useCustomPayload')}
                  selected={useCustomPayload}
                  onPress={() => setUseCustomPayload((prev) => !prev)}
                />
                {useCustomPayload ? (
                  <TextInput
                    multiline
                    placeholder={t(
                      'settings.developer.qr.customPayloadPlaceholder'
                    )}
                    placeholderTextColor={Colors.gray[400]}
                    style={styles.customInput}
                    value={customPayload}
                    onChangeText={setCustomPayload}
                  />
                ) : (
                  <SSText size="xs" type="mono" color="muted">
                    {`${activePreset.description} · SHA-256: ${activeSha256Preview}…`}
                  </SSText>
                )}

                {!isEmitting ? (
                  <SSButton
                    label={t('settings.developer.qr.startSend')}
                    variant="secondary"
                    onPress={handleStartSend}
                  />
                ) : null}
              </SSVStack>
            ) : (
              <SSVStack gap="md">
                {isScanning && permission?.granted ? (
                  <SSVStack gap="sm" itemsCenter>
                    <View
                      style={[
                        styles.cameraBox,
                        { height: cameraSize, width: cameraSize }
                      ]}
                    >
                      <SSQrScanner
                        onScan={handleCodeScanned}
                        onMetrics={setScannerMetrics}
                        torch={torch}
                        zoom={zoom}
                        style={{ height: cameraSize, width: cameraSize }}
                      />
                    </View>
                    <SSHStack gap="sm" style={styles.fullWidth}>
                      <View style={styles.flexOne}>
                        <SSText size="xs" type="mono">
                          {`Zoom ${(1 + zoom).toFixed(1)}×`}
                        </SSText>
                        <Slider
                          minimumValue={0}
                          maximumValue={1}
                          step={0.05}
                          value={zoom}
                          onValueChange={(v) => setZoom(v[0])}
                          minimumTrackTintColor={Colors.white}
                          maximumTrackTintColor={Colors.gray[700]}
                          thumbTintColor={Colors.white}
                        />
                      </View>
                      <SSButton
                        label={
                          torch ? t('camera.torchOn') : t('camera.torchOff')
                        }
                        variant={torch ? 'secondary' : 'outline'}
                        onPress={() => setTorch((prev) => !prev)}
                      />
                    </SSHStack>
                  </SSVStack>
                ) : null}

                {snapshot ? (
                  <SSVStack gap="xs" style={styles.card}>
                    <SSText uppercase weight="medium">
                      {`${t('common.progress')}: ${progressPct}%`}
                    </SSText>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${progressPct}%` }
                        ]}
                      />
                    </View>
                    <SSText size="xs" type="mono">
                      {`Protocol: ${snapshot.detectedProtocol ?? 'detecting'} | Parts: ${snapshot.uniqueParts}/${snapshot.totalParts}${snapshot.fountainPartsReceived > 0 ? ` (+${snapshot.fountainPartsReceived} parity)` : ''}`}
                    </SSText>
                    <SSText size="xs" type="mono" color="muted">
                      {`Frames: ${snapshot.framesScanned} | Effective: ${snapshot.framesPerSecond.toFixed(1)} fps | Elapsed: ${(snapshot.elapsedMs / 1000).toFixed(2)}s`}
                    </SSText>
                  </SSVStack>
                ) : null}

                <SSHStack gap="sm">
                  <View style={styles.flexOne}>
                    <SSButton
                      label={
                        isScanning
                          ? t('settings.developer.qr.stopReceive')
                          : t('settings.developer.qr.startReceive')
                      }
                      variant={isScanning ? 'danger' : 'secondary'}
                      onPress={handleStartReceive}
                    />
                  </View>
                  {snapshot ? (
                    <SSButton
                      label={t('qrcode.scan.reset')}
                      variant="outline"
                      onPress={handleResetReceiver}
                    />
                  ) : null}
                </SSHStack>
              </SSVStack>
            )}

            {lastResult ? (
              <SSVStack gap="xs" style={styles.card}>
                <SSText uppercase weight="medium">
                  {t('settings.developer.qr.lastResultTitle')}
                </SSText>
                <SSText size="xs" type="mono">
                  {`Protocol: ${lastResult.protocol.toUpperCase()} | Size: ${formatBytes(lastResult.rawByteLength, BYTES_PER_KIB)}${lastResult.compressedByteLength ? ` (zlib ${formatBytes(lastResult.compressedByteLength, BYTES_PER_KIB)})` : ''}`}
                </SSText>
                <SSText size="xs" type="mono">
                  {`Duration: ${(lastResult.elapsedMs / 1000).toFixed(2)}s | Throughput: ${formatThroughput(lastResult.bytesPerSecond)} | Scan FPS: ${lastResult.framesPerSecond.toFixed(1)}`}
                </SSText>
                <SSText size="xs" type="mono">
                  {`Parts: ${lastResult.uniqueParts}/${lastResult.totalParts} (frames=${lastResult.framesScanned}, parity=${lastResult.fountainPartsReceived})`}
                </SSText>
                <SSText size="xs" type="mono">
                  {`Preset match: ${matchedPresetId ? `${matchedPresetId} (SHA-256 VERIFIED)` : 'custom / unknown'}`}
                </SSText>
                <SSText size="xs" type="mono" color="muted">
                  {`SHA-256: ${lastResult.sha256Hex}`}
                </SSText>
                <SSText size="xs" type="mono" color="muted" numberOfLines={3}>
                  {`Preview: ${lastResult.payload.slice(0, 140)}`}
                </SSText>
              </SSVStack>
            ) : null}

            <SSSeparator color="gradient" />

            <SSVStack gap="xs">
              <SSHStack justifyBetween>
                <SSText uppercase weight="medium">
                  {t('settings.developer.qr.logsTitle')}
                </SSText>
                <SSHStack gap="xs">
                  <View style={styles.logAction}>
                    <SSButton
                      label={t('common.copy')}
                      variant="outline"
                      onPress={() => void handleCopyLogs()}
                    />
                  </View>
                  <View style={styles.logAction}>
                    <SSButton
                      label={t('common.clear')}
                      variant="outline"
                      onPress={() => setLogLines([])}
                    />
                  </View>
                </SSHStack>
              </SSHStack>
              <View style={styles.logBox}>
                {logLines.length === 0 ? (
                  <SSText size="xs" type="mono" color="muted">
                    {t('settings.developer.qr.logsEmpty')}
                  </SSText>
                ) : (
                  logLines.map((line, idx) => (
                    <SSText key={`${idx}-${line}`} size="xs" type="mono">
                      {line}
                    </SSText>
                  ))
                )}
              </View>
            </SSVStack>
          </SSVStack>
        </ScrollView>
      </SSMainLayout>
    </>
  )
}

export default function DeveloperQr() {
  return (
    <SSDeveloperRoute>
      <DeveloperQrScreen />
    </SSDeveloperRoute>
  )
}

const styles = StyleSheet.create({
  cameraBox: {
    borderRadius: 4,
    overflow: 'hidden'
  },
  card: {
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[800],
    borderRadius: 4,
    borderWidth: 1,
    padding: 12
  },
  container: {
    paddingBottom: 48
  },
  customInput: {
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[700],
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
  fullWidth: {
    width: '100%'
  },
  logAction: {
    width: 88
  },
  logBox: {
    backgroundColor: Colors.gray[950],
    borderColor: Colors.gray[800],
    borderRadius: 4,
    borderWidth: 1,
    gap: 4,
    minHeight: 100,
    padding: 10
  },
  progressFill: {
    backgroundColor: Colors.white,
    borderRadius: 2,
    height: 6
  },
  progressTrack: {
    backgroundColor: Colors.gray[800],
    borderRadius: 2,
    height: 6,
    overflow: 'hidden',
    width: '100%'
  },
  qrCard: {
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[800],
    borderRadius: 4,
    borderWidth: 1,
    padding: 12
  },
  qrFrame: {
    alignItems: 'center',
    backgroundColor: Colors.white,
    borderRadius: 4,
    padding: QR_DISPLAY_PADDING
  },
  rowWrap: {
    flexWrap: 'wrap'
  }
})
