import { Slider } from '@miblanchard/react-native-slider'
import { useCameraPermissions } from 'expo-camera'
import type { AvailableLenses } from 'expo-camera'
import { useCallback, useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { toast } from 'sonner-native'

import SSButton from '@/components/SSButton'
import SSLoader from '@/components/SSLoader'
import SSModal from '@/components/SSModal'
import SSQrScanner from '@/components/SSQrScanner'
import SSText from '@/components/SSText'
import { PSBT_MAGIC_BASE64 } from '@/constants/btc'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import { isBBQRFragment } from '@/utils/bbqr'
import {
  detectContentByContext,
  prepareEcashTokenInput
} from '@/utils/contentDetector'
import type { ContentContext, DetectedContent } from '@/utils/contentDetector'
import { readEcashToken } from '@/utils/ecashToken'
import { detectAndDecodeSeedQR } from '@/utils/seedqr'
import {
  createURStreamDecoder,
  decodeURGeneric,
  decodeURToPSBT
} from '@/utils/ur'
import type { URStreamDecoder } from '@/utils/ur'
import {
  decodeBBQRWalletPayload,
  interpretAssembledTextPayload
} from '@/utils/walletQrPayload'

import SSPressable from './SSPressable'

type SSCameraModalProps = {
  visible: boolean
  onClose: () => void
  onContentScanned: (content: DetectedContent) => void
  context: ContentContext
  title?: string
}

type MultiPartType = 'raw' | 'bbqr' | 'ur'

type ProgressUI = {
  type: MultiPartType | null
  total: number
  received: number
  scannedIndices: number[]
  urExpected: number
  urProgress: number
  urFountainParts: number
}

type RawState = {
  type: 'raw' | 'bbqr'
  total: number
  chunks: Map<number, string>
  scanned: Set<number>
}

type QRInfo =
  | { type: 'raw' | 'bbqr'; content: string; current: number; total: number }
  | { type: 'ur'; content: string }
  | { type: 'single'; content: string }

const MAX_ZOOM = 1
const CAMERA_SIZE = 400

const LENS_LABEL_ULTRA_WIDE = '0.5×'
const LENS_LABEL_WIDE = '1×'

function getLensLabel(lens: string): string {
  if (lens.includes('UltraWide') || lens.includes('DualWide')) {
    return LENS_LABEL_ULTRA_WIDE
  }
  if (
    lens.includes('WideAngle') ||
    lens.includes('Dual') ||
    lens.includes('Triple')
  ) {
    return LENS_LABEL_WIDE
  }
  if (lens.includes('Telephoto')) {
    return t('camera.lens.tele')
  }
  const parts = lens.replace(/builtIn/, '').split(/(?=[A-Z])/)
  return parts.join(' ')
}

const PERCENT = 100

function getUrProgressLabel({
  received,
  urExpected,
  urFountainParts,
  urProgress
}: ProgressUI) {
  if (urExpected === 0) {
    return t('camera.urFountainFragments', { received })
  }
  const counts = {
    expected: urExpected,
    percent: Math.round(urProgress * PERCENT),
    received
  }
  if (urFountainParts === 0) {
    return t('camera.urFountainProgress', counts)
  }
  return t('camera.urFountainProgressWithParity', {
    ...counts,
    parity: urFountainParts
  })
}

const INITIAL_PROGRESS: ProgressUI = {
  received: 0,
  scannedIndices: [],
  total: 0,
  type: null,
  urExpected: 0,
  urFountainParts: 0,
  urProgress: 0
}

function detectQRType(data: string): QRInfo {
  const rawMatch = data.match(/^p(\d+)of(\d+)\s/i)
  if (rawMatch) {
    return {
      content: data.slice(rawMatch[0].length),
      current: Number.parseInt(rawMatch[1], 10) - 1,
      total: Number.parseInt(rawMatch[2], 10),
      type: 'raw'
    }
  }

  if (isBBQRFragment(data)) {
    const total = Number.parseInt(data.slice(4, 6), 36)
    const current = Number.parseInt(data.slice(6, 8), 36)
    return {
      content: data,
      current,
      total,
      type: 'bbqr'
    }
  }

  if (data.toLowerCase().startsWith('ur:')) {
    return { content: data, type: 'ur' }
  }

  return { content: data, type: 'single' }
}

function assembleRawMultiPart(
  type: 'raw' | 'bbqr',
  chunks: Map<number, string>,
  context: SSCameraModalProps['context']
): string | null {
  const sortedChunks = [...chunks.entries()]
    .toSorted(([a], [b]) => a - b)
    .map(([, content]) => content)

  if (type === 'raw') {
    return interpretAssembledTextPayload(sortedChunks.join(''), context)
  }

  try {
    return decodeBBQRWalletPayload(sortedChunks)
  } catch {
    return null
  }
}

function waitForNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve())
  })
}

function isPartialCashuChunk(data: string) {
  const trimmed = prepareEcashTokenInput(data)
  if (!/^cashu[AB]/i.test(trimmed)) {
    return false
  }
  // Length alone is ambiguous: small Cashu V4 (`cashuB...`) tokens with
  // few proofs can be under 300 chars, so a static QR of a valid token
  // would be wrongly rejected. Instead, ask the library to read it — if it
  // parses into a complete token it's a real single QR; otherwise it's a
  // raw slice from the legacy animated sender.
  const token = readEcashToken(trimmed)
  return !token || token.proofAmounts.length === 0
}

function decodeSingleUR(content: string): string | null {
  try {
    return decodeURGeneric(content)
  } catch {
    try {
      return decodeURToPSBT(content)
    } catch {
      return null
    }
  }
}

function SSCameraModal({
  visible,
  onClose,
  onContentScanned,
  context,
  title
}: SSCameraModalProps) {
  const [permission, requestPermission] = useCameraPermissions()
  const [isFinalizing, setIsFinalizing] = useState(false)
  const [progress, setProgress] = useState<ProgressUI>(INITIAL_PROGRESS)
  const [zoom, setZoom] = useState(0)
  const [torch, setTorch] = useState(false)
  const [availableLenses, setAvailableLenses] = useState<string[]>([])
  const [selectedLens, setSelectedLens] = useState<string | undefined>(
    undefined
  )

  // Refs hold the hot-path scanner state so the async barcode handler can
  // read current values without being re-created on every setState. This is
  // the core fix for "Maximum update depth exceeded" under rapid frame
  // callbacks from the scanner.
  const rawStateRef = useRef<RawState | null>(null)
  const urDecoderRef = useRef<URStreamDecoder | null>(null)
  const processingRef = useRef(false)
  const lastDataRef = useRef<string | null>(null)
  const warnedPartialCashuRef = useRef(false)
  const finishedRef = useRef(false)

  // Mirror parent-provided callbacks into refs so the scan handlers never
  // depend on the callback identities. Parents typically pass inline arrows
  // (e.g. `onClose={() => setVisible(false)}`), which change on every render.
  // Without this indirection, every parent render would cascade into a brand
  // new scan callback, re-register the native camera listener,
  // and — combined with the rapid frame rate — can push React into the
  // "Maximum update depth exceeded" guard. Keeping the refs stable lets us
  // build the scan pipeline once with an empty dep array.
  const contextRef = useRef(context)
  const onCloseRef = useRef(onClose)
  const onContentScannedRef = useRef(onContentScanned)

  useEffect(() => {
    contextRef.current = context
    onCloseRef.current = onClose
    onContentScannedRef.current = onContentScanned
  }, [context, onClose, onContentScanned])

  const resetScanRefs = useCallback(() => {
    rawStateRef.current = null
    if (urDecoderRef.current) {
      urDecoderRef.current.reset()
      urDecoderRef.current = null
    }
    processingRef.current = false
    lastDataRef.current = null
    warnedPartialCashuRef.current = false
    finishedRef.current = false
    setProgress(INITIAL_PROGRESS)
  }, [])

  const resetScanState = useCallback(() => {
    resetScanRefs()
    setIsFinalizing(false)
    setZoom(0)
    setTorch(false)
  }, [resetScanRefs])

  const finalizeWithContent = useCallback(
    async (assembled: string) => {
      finishedRef.current = true
      setIsFinalizing(true)

      await waitForNextFrame()

      const detected = detectContentByContext(assembled, contextRef.current)

      if (!detected.isValid) {
        onCloseRef.current()
        resetScanRefs()
        setIsFinalizing(false)
        setTimeout(() => {
          toast.error(t('camera.error.invalidContent'))
        }, 100)
        return
      }

      onContentScannedRef.current(detected)

      requestAnimationFrame(() => {
        onCloseRef.current()
        resetScanRefs()
      })
    },
    [resetScanRefs]
  )

  const handleModalClose = useCallback(() => {
    if (isFinalizing) {
      return
    }
    onClose()
  }, [isFinalizing, onClose])

  const handleSinglePayload = useCallback(
    async (data: string) => {
      setIsFinalizing(true)
      let finalContent = data

      try {
        if (isBBQRFragment(data)) {
          const decoded = decodeBBQRWalletPayload([data])
          if (decoded) {
            finalContent = decoded
          } else {
            setIsFinalizing(false)
            toast.error(t('camera.error.bbqrDecodeFailed'))
            return
          }
        } else if (data.startsWith(PSBT_MAGIC_BASE64)) {
          finalContent = Buffer.from(data, 'base64').toString('hex')
        } else if (data.toLowerCase().startsWith('ur:')) {
          const decoded = decodeSingleUR(data)
          if (decoded) {
            finalContent = decoded
          } else {
            setIsFinalizing(false)
            toast.error(t('camera.error.urDecodeFailed'))
            return
          }
        } else {
          const decodedMnemonic = detectAndDecodeSeedQR(data)
          if (decodedMnemonic) {
            finishedRef.current = true
            await waitForNextFrame()
            onContentScannedRef.current({
              cleaned: data,
              isValid: true,
              metadata: { mnemonic: decodedMnemonic },
              raw: data,
              type: 'seed_qr'
            })
            requestAnimationFrame(() => {
              onCloseRef.current()
              resetScanState()
            })
            return
          }
        }
      } catch {
        setIsFinalizing(false)
        toast.error(t('camera.error.processFailed'))
        return
      }

      await finalizeWithContent(finalContent)
    },
    [finalizeWithContent, resetScanState]
  )

  const warnPartialCashu = useCallback(() => {
    if (warnedPartialCashuRef.current) {
      return
    }
    warnedPartialCashuRef.current = true
    setTimeout(() => {
      toast.error(t('camera.error.partialCashuChunk'))
    }, 100)
  }, [])

  const handleURPart = useCallback(
    async (fragment: string) => {
      if (!urDecoderRef.current) {
        urDecoderRef.current = createURStreamDecoder()
        rawStateRef.current = null
      }
      const decoder = urDecoderRef.current
      decoder.receivePart(fragment)

      if (decoder.isComplete()) {
        const result = decoder.result()
        if (result) {
          await finalizeWithContent(result)
          return
        }
      }

      // Update UI progress; coerce into discrete integer counts to avoid
      // spurious re-renders on identical values.
      const received = decoder.linearPartCount()
      const expected = decoder.expectedPartCount()
      const urProgress = Math.min(1, Math.max(0, decoder.progress()))
      const urFountainParts = decoder.fountainPartCount()
      setProgress((prev) => {
        if (
          prev.type === 'ur' &&
          prev.received === received &&
          prev.urExpected === expected &&
          Math.abs(prev.urProgress - urProgress) < 0.01 &&
          prev.urFountainParts === urFountainParts
        ) {
          return prev
        }
        return {
          received,
          scannedIndices: [],
          total: expected,
          type: 'ur',
          urExpected: expected,
          urFountainParts,
          urProgress
        }
      })
    },
    [finalizeWithContent]
  )

  const handleRawOrBBQRPart = useCallback(
    async (
      type: 'raw' | 'bbqr',
      content: string,
      current: number,
      total: number
    ) => {
      // If a different multi-part type was previously in progress, reset.
      if (urDecoderRef.current) {
        urDecoderRef.current.reset()
        urDecoderRef.current = null
      }

      const state = rawStateRef.current
      if (!state || state.type !== type || state.total !== total) {
        rawStateRef.current = {
          chunks: new Map([[current, content]]),
          scanned: new Set([current]),
          total,
          type
        }
        setProgress((prev) => {
          if (
            prev.type === type &&
            prev.total === total &&
            prev.received === 1 &&
            prev.scannedIndices.length === 1 &&
            prev.scannedIndices[0] === current
          ) {
            return prev
          }
          return {
            received: 1,
            scannedIndices: [current],
            total,
            type,
            urExpected: 0,
            urFountainParts: 0,
            urProgress: 0
          }
        })
        return
      }

      if (state.scanned.has(current)) {
        return
      }

      state.scanned.add(current)
      state.chunks.set(current, content)
      const scannedIndices = [...state.scanned]
      const receivedCount = state.scanned.size
      setProgress((prev) => {
        if (
          prev.type === type &&
          prev.total === total &&
          prev.received === receivedCount
        ) {
          return prev
        }
        return {
          received: receivedCount,
          scannedIndices,
          total,
          type,
          urExpected: 0,
          urFountainParts: 0,
          urProgress: 0
        }
      })

      if (state.scanned.size !== total) {
        return
      }

      const assembled = assembleRawMultiPart(
        type,
        state.chunks,
        contextRef.current
      )
      if (!assembled) {
        toast.error(t('camera.error.assembleFailed'))
        resetScanState()
        return
      }
      await finalizeWithContent(assembled)
    },
    [finalizeWithContent, resetScanState]
  )

  function handleLensSelect(lens: string) {
    setSelectedLens(lens)
    setZoom(0)
  }

  const routeQRCode = useCallback(
    async (data: string) => {
      const qrInfo = detectQRType(data)

      if (qrInfo.type === 'ur') {
        await handleURPart(qrInfo.content)
        return
      }

      if (qrInfo.type === 'raw' || qrInfo.type === 'bbqr') {
        if (qrInfo.total <= 1) {
          await handleSinglePayload(qrInfo.content)
          return
        }
        await handleRawOrBBQRPart(
          qrInfo.type,
          qrInfo.content,
          qrInfo.current,
          qrInfo.total
        )
        return
      }

      // Single, unenveloped QR. Detect legacy animated-ecash raw slices
      // and show a one-shot warning instead of spamming toasts on every
      // animation frame (which also contributed to the update-depth bug).
      if (isPartialCashuChunk(qrInfo.content)) {
        warnPartialCashu()
        return
      }

      await handleSinglePayload(qrInfo.content)
    },
    [handleRawOrBBQRPart, handleSinglePayload, handleURPart, warnPartialCashu]
  )

  const handleQRCodeScanned = useCallback(
    async (data: string) => {
      if (!data) {
        return
      }
      if (finishedRef.current) {
        return
      }
      // Dedupe identical consecutive frames (animated senders emit the same
      // frame for ~500 ms, which is 15+ camera frames).
      if (data === lastDataRef.current) {
        return
      }
      if (processingRef.current) {
        return
      }
      processingRef.current = true
      lastDataRef.current = data

      await routeQRCode(data)
        .catch((error: unknown) => {
          setIsFinalizing(false)
          toast.error(error instanceof Error ? error.message : String(error))
        })
        .finally(() => {
          processingRef.current = false
        })
    },
    [routeQRCode]
  )

  // The scan entry point reads from a ref so the scanner sees the same
  // function reference across every render. Even if `handleQRCodeScanned`
  // changes identity, native listener registration is stable.
  const handleQRCodeScannedRef = useRef(handleQRCodeScanned)
  useEffect(() => {
    handleQRCodeScannedRef.current = handleQRCodeScanned
  }, [handleQRCodeScanned])

  const onScan = useCallback((payload: string) => {
    void handleQRCodeScannedRef.current(payload)
  }, [])

  useEffect(() => {
    if (!visible) {
      resetScanState()
    }
  }, [visible, resetScanState])

  const progressType = progress.type
  const progressReceived = progress.received
  const progressTotal = progress.total

  return (
    <SSModal
      visible={visible}
      fullOpacity
      dismissible={!isFinalizing}
      onClose={handleModalClose}
      showLabel={!isFinalizing}
      dismissible={!isFinalizing}
    >
      <SSVStack itemsCenter widthFull gap="md">
        <SSText color="muted" uppercase>
          {isFinalizing
            ? t('camera.detected')
            : title ||
              (progressType
                ? `Scanning ${progressType.toUpperCase()} QR Code`
                : t('transaction.build.options.importOutputs.qrcode'))}
        </SSText>

        <View
          style={{
            height: CAMERA_SIZE,
            position: 'relative',
            width: CAMERA_SIZE
          }}
        >
          {/* Mounted only once granted: a camera view created before the
              permission prompt never starts its session. */}
          {permission?.granted ? (
            <SSQrScanner
              onScan={isFinalizing ? undefined : onScan}
              onAvailableLensesChanged={(event: AvailableLenses) => {
                const lenses = event.lenses.map((lens) => lens.deviceType)
                if (lenses.length < 2) {
                  return
                }
                setAvailableLenses(lenses)
                setSelectedLens((prev) => prev ?? lenses[0])
              }}
              torch={torch}
              zoom={zoom}
              selectedLens={selectedLens}
              style={{ height: CAMERA_SIZE, width: CAMERA_SIZE }}
            />
          ) : null}
          {isFinalizing ? (
            <View
              style={{
                alignItems: 'center',
                backgroundColor: 'rgba(0,0,0,0.85)',
                bottom: 0,
                gap: 12,
                justifyContent: 'center',
                left: 0,
                position: 'absolute',
                right: 0,
                top: 0
              }}
            >
              <SSLoader />
              <SSText color="white" center>
                {t('camera.detected')}
              </SSText>
              <SSText color="muted" center size="sm">
                {t('camera.loadingContent')}
              </SSText>
            </View>
          ) : null}
        </View>
        <View
          style={{
            alignItems: 'center',
            gap: 4,
            marginTop: 8
          }}
        >
          {availableLenses.length > 1 && (
            <View
              style={{
                backgroundColor: 'rgba(0,0,0,0.45)',
                borderRadius: 20,
                flexDirection: 'row',
                gap: 2,
                padding: 4
              }}
            >
              {availableLenses.map((lens) => {
                const active = lens === selectedLens
                return (
                  <SSPressable
                    key={lens}
                    onPress={() => handleLensSelect(lens)}
                    accessibilityLabel={getLensLabel(lens)}
                    style={{
                      backgroundColor: active ? Colors.white : 'transparent',
                      borderRadius: 16,
                      minWidth: 44,
                      paddingHorizontal: 10,
                      paddingVertical: 4
                    }}
                  >
                    <SSText
                      color={active ? 'black' : 'white'}
                      size="sm"
                      style={{ textAlign: 'center' }}
                    >
                      {getLensLabel(lens)}
                    </SSText>
                  </SSPressable>
                )
              })}
            </View>
          )}
          <View
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              gap: 12
            }}
          >
            <SSText
              color="white"
              size="xl"
              weight="light"
              style={{ opacity: 0.85, textAlign: 'center' }}
            >
              {(1 + zoom).toFixed(1)}×
            </SSText>
            <SSPressable
              onPress={() => setTorch((prev) => !prev)}
              accessibilityLabel={t('camera.torch')}
              style={{
                backgroundColor: torch ? Colors.white : 'rgba(0,0,0,0.45)',
                borderRadius: 16,
                paddingHorizontal: 12,
                paddingVertical: 4
              }}
            >
              <SSText color={torch ? 'black' : 'white'} size="xs" uppercase>
                {torch ? t('camera.torchOn') : t('camera.torchOff')}
              </SSText>
            </SSPressable>
          </View>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: 'rgba(0,0,0,0.45)',
              borderRadius: 24,
              paddingHorizontal: 14,
              width: 300
            }}
          >
            <Slider
              minimumValue={0}
              maximumValue={MAX_ZOOM}
              value={zoom}
              step={0.05}
              containerStyle={{ width: '100%' }}
              minimumTrackTintColor={Colors.white}
              maximumTrackTintColor="rgba(255,255,255,0.3)"
              thumbTintColor={Colors.white}
              onValueChange={(v) => setZoom(v[0])}
              trackStyle={{ borderRadius: 4, height: 2 }}
              thumbStyle={{ borderRadius: 10, height: 20, width: 20 }}
            />
          </View>
        </View>
        {progressType && (
          <SSVStack itemsCenter gap="xs" style={{ marginBottom: 10 }}>
            {progressType === 'ur' ? (
              <>
                <SSText color="white" center>
                  {getUrProgressLabel(progress)}
                </SSText>
                <View
                  style={{
                    backgroundColor: Colors.gray[700],
                    borderRadius: 2,
                    height: 4,
                    width: 300
                  }}
                >
                  <View
                    style={{
                      backgroundColor: Colors.white,
                      borderRadius: 2,
                      height: 4,
                      maxWidth: 300,
                      width: Math.min(300, progress.urProgress * 300)
                    }}
                  />
                </View>
              </>
            ) : (
              <>
                <SSText color="white" center>
                  {`${t('common.progress')}: ${progressReceived}/${progressTotal} chunks`}
                </SSText>
                <View
                  style={{
                    backgroundColor: Colors.gray[700],
                    borderRadius: 2,
                    height: 4,
                    width: 300
                  }}
                >
                  <View
                    style={{
                      backgroundColor: Colors.white,
                      borderRadius: 2,
                      height: 4,
                      maxWidth: 300,
                      width:
                        progressTotal > 0
                          ? Math.min(
                              300,
                              (progressReceived / progressTotal) * 300
                            )
                          : 0
                    }}
                  />
                </View>
                <SSText color="muted" size="sm" center>
                  {`Scanned parts: ${progress.scannedIndices
                    .toSorted((a, b) => a - b)
                    .map((n) => n + 1)
                    .join(', ')}`}
                </SSText>
              </>
            )}
          </SSVStack>
        )}
        {!permission?.granted && (
          <SSButton
            label={t('camera.enableCameraAccess')}
            onPress={requestPermission}
          />
        )}
        {progressType && (
          <SSButton
            label={t('qrcode.scan.reset')}
            variant="outline"
            onPress={resetScanState}
            style={{ marginTop: 10, width: 200 }}
          />
        )}
      </SSVStack>
    </SSModal>
  )
}

export default SSCameraModal
