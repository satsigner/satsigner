import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import type { AppStateStatus } from 'react-native'
import NfcManager, { Ndef, NfcTech } from 'react-native-nfc-manager'

import {
  NFC_AVAILABILITY_RETRY_MS,
  NFC_MAX_NDEF_T4T_BYTES
} from '@/constants/nfc'
import type {
  NfcEmitMode,
  NfcPayloadKind,
  NfcTransferProgress,
  NfcTransferStats
} from '@/types/models/Nfc'
import { getNfcAdapterStatus } from '@/utils/nfcAdapterStatus'
import { NfcCancelledError, NfcDisabledError } from '@/utils/nfcError'
import {
  addHceEventListener,
  canUseAndroidHce,
  startHceEmulation,
  stopHceEmulation
} from '@/utils/nfcHce'
import type { NativeHceEvent } from '@/utils/nfcHce'
import {
  bytesToBase64,
  computeThroughputBytesPerSec,
  encodeTransferEnvelope
} from '@/utils/nfcProtocol'
import { toNfcSessionError } from '@/utils/nfcSession'
import {
  cancelNfcTechnologyRequest,
  releaseNfcTechnology,
  requestNfcTechnology
} from '@/utils/nfcTechnology'

export type EmitNfcOptions = {
  compress?: boolean
  kind?: NfcPayloadKind
  mode?: NfcEmitMode
  onEvent?: (event: NativeHceEvent) => void
  onProgress?: (progress: NfcTransferProgress) => void
}

function getVerboseError(error: unknown, defaultMessage: string) {
  if (!(error instanceof Error)) {
    return defaultMessage
  }

  const verboseErrors = [
    {
      errorMessage:
        'Failed to write to NFC tag. Keep the tag steady and close to the device.',
      errorType: 'ioexception'
    },
    {
      errorMessage: 'This NFC tag does not support NDEF messages.',
      errorType: 'ndef'
    },
    {
      errorMessage: 'This NFC tag is read-only.',
      errorType: 'readonly'
    },
    {
      errorMessage: 'This NFC tag has insufficient memory for this PSBT.',
      errorType: 'insufficient'
    }
  ]

  for (const { errorType, errorMessage } of verboseErrors) {
    if (error.message.toLowerCase().includes(errorType)) {
      return errorMessage
    }
  }
  return error.message
}

function encodeOptionalNdefBase64(data: string): string | null {
  if (Buffer.byteLength(data, 'utf8') > NFC_MAX_NDEF_T4T_BYTES) {
    return null
  }
  const encoded = Ndef.encodeMessage([Ndef.textRecord(data, 'en')])
  if (!encoded || encoded.length > NFC_MAX_NDEF_T4T_BYTES) {
    return null
  }
  return bytesToBase64(new Uint8Array(encoded))
}

export function useNFCEmitter() {
  const [isSupported, setIsSupported] = useState(false)
  const [isEnabled, setIsEnabled] = useState(false)
  const [isEmitting, setIsEmitting] = useState(false)
  const [isHceSupported, setIsHceSupported] = useState(false)
  const [progress, setProgress] = useState<NfcTransferProgress | null>(null)

  const hceCancelRef = useRef<(() => void) | null>(null)
  const sessionRef = useRef(0)
  const tagRequestActiveRef = useRef(false)

  const isHardwareSupported = isSupported
  const isAvailable = isSupported && isEnabled

  const checkNFCAvailability = useCallback(async () => {
    const status = await getNfcAdapterStatus()
    setIsSupported(status.isSupported)
    setIsEnabled(status.isEnabled)
    setIsHceSupported(canUseAndroidHce())
  }, [])

  useEffect(() => {
    checkNFCAvailability()

    const retryTimer = setTimeout(() => {
      checkNFCAvailability()
    }, NFC_AVAILABILITY_RETRY_MS)

    const onAppState = (next: AppStateStatus) => {
      // Emulation keeps answering readers after the app leaves the screen, so
      // stop it rather than serve the payload while the user cannot see it.
      if (next === 'background') {
        hceCancelRef.current?.()
        return
      }
      if (next === 'active') {
        checkNFCAvailability()
      }
    }
    const appSub = AppState.addEventListener('change', onAppState)

    return () => {
      clearTimeout(retryTimer)
      appSub.remove()
      sessionRef.current += 1
      hceCancelRef.current?.()
      if (tagRequestActiveRef.current) {
        void cancelNfcTechnologyRequest()
      }
    }
  }, [checkNFCAvailability])

  function beginSession() {
    sessionRef.current += 1
    return sessionRef.current
  }

  function isCurrentSession(sessionId: number) {
    return sessionRef.current === sessionId
  }

  function finishTagSession(sessionId: number) {
    if (!isCurrentSession(sessionId)) {
      return
    }
    tagRequestActiveRef.current = false
    setIsEmitting(false)
  }

  // The cancel that ended a stale send already closed its link, and a newer
  // request may own NFC by now.
  function releaseTagSession(sessionId: number) {
    if (!isCurrentSession(sessionId)) {
      return
    }
    finishTagSession(sessionId)
    void releaseNfcTechnology()
  }

  function emitViaHce(
    data: string,
    options: EmitNfcOptions
  ): Promise<NfcTransferStats> {
    const kind = options.kind ?? 'text'
    const envelope = encodeTransferEnvelope(data, kind, {
      compress: options.compress
    })
    const payloadBase64 = bytesToBase64(envelope.envelopeBytes)
    const ndefBase64 = encodeOptionalNdefBase64(data)
    const startedAtRef = { value: Date.now() }
    const lastChunkInfo = { count: 0, size: 0 }

    setIsEmitting(true)
    setProgress({
      bytesTransferred: 0,
      chunkIndex: 0,
      chunkSize: 0,
      elapsedMs: 0,
      protocol: 'satsigner-hce',
      totalBytes: envelope.wireByteLength
    })

    return new Promise<NfcTransferStats>((resolve, reject) => {
      const settled = { done: false }

      const cleanup = () => {
        subscription.remove()
        hceCancelRef.current = null
        setIsEmitting(false)
        stopHceEmulation()
      }

      const subscription = addHceEventListener((event) => {
        options.onEvent?.(event)

        if (event.type === 'reader_selected') {
          startedAtRef.value = Date.now()
          const nextProgress: NfcTransferProgress = {
            bytesTransferred: 0,
            chunkIndex: 0,
            chunkSize: 0,
            elapsedMs: 0,
            protocol:
              event.protocol === 'satsigner' ? 'satsigner-hce' : 'ndef-t4t',
            totalBytes: event.totalBytes
          }
          setProgress(nextProgress)
          options.onProgress?.(nextProgress)
          return
        }

        if (event.type === 'chunk_sent') {
          lastChunkInfo.count = event.chunkIndex
          lastChunkInfo.size = event.chunkSize
          const nextProgress: NfcTransferProgress = {
            bytesTransferred: event.bytesTransferred,
            chunkIndex: event.chunkIndex,
            chunkSize: event.chunkSize,
            elapsedMs: Date.now() - startedAtRef.value,
            protocol: 'satsigner-hce',
            totalBytes: event.totalBytes
          }
          setProgress(nextProgress)
          options.onProgress?.(nextProgress)
          return
        }

        if (event.type === 'transfer_complete' && !settled.done) {
          settled.done = true
          const elapsedMs = Math.max(1, Date.now() - startedAtRef.value)
          const wireBytes = event.totalBytes
          const isSatsignerTransfer = event.protocol === 'satsigner'
          const protocol = isSatsignerTransfer ? 'satsigner-hce' : 'ndef-t4t'
          const finalProgress: NfcTransferProgress = {
            bytesTransferred: wireBytes,
            chunkIndex: lastChunkInfo.count,
            chunkSize: lastChunkInfo.size,
            elapsedMs,
            protocol,
            totalBytes: wireBytes
          }
          setProgress(finalProgress)
          options.onProgress?.(finalProgress)
          cleanup()
          resolve({
            chunkCount: lastChunkInfo.count,
            chunkSize: lastChunkInfo.size,
            compressed: isSatsignerTransfer && envelope.compressed,
            elapsedMs,
            integrityVerified: isSatsignerTransfer,
            kind,
            maxTransceiveLength: null,
            protocol,
            rawByteLength: envelope.rawByteLength,
            sha256Hex: envelope.sha256Hex,
            throughputBytesPerSec: computeThroughputBytesPerSec(
              wireBytes,
              elapsedMs
            ),
            wireByteLength: wireBytes
          })
        }
      })

      hceCancelRef.current = () => {
        if (settled.done) {
          return
        }
        settled.done = true
        cleanup()
        reject(new NfcCancelledError())
      }

      async function beginEmulation() {
        try {
          await startHceEmulation(
            payloadBase64,
            ndefBase64,
            envelope.transferIdHash
          )
        } catch (startError) {
          if (settled.done) {
            return
          }
          settled.done = true
          cleanup()
          reject(
            startError instanceof Error
              ? startError
              : new Error(String(startError))
          )
        }
      }

      void beginEmulation()
    })
  }

  async function emitToPhysicalTag(
    data: string,
    sessionId: number
  ): Promise<void> {
    tagRequestActiveRef.current = true
    setIsEmitting(true)
    setProgress(null)
    try {
      await requestNfcTechnology(NfcTech.Ndef)
    } catch (requestError) {
      finishTagSession(sessionId)
      throw isCurrentSession(sessionId)
        ? toNfcSessionError(requestError)
        : new NfcCancelledError()
    }

    // A tag can arrive just before the cancel, which then closes its link.
    if (!isCurrentSession(sessionId)) {
      throw new NfcCancelledError()
    }

    const bytes = Ndef.encodeMessage([
      Ndef.textRecord(data, 'en', { id: 'PSBT' })
    ])
    if (!bytes) {
      releaseTagSession(sessionId)
      throw new Error('Failed to encode NDEF message')
    }

    try {
      await NfcManager.ndefHandler.writeNdefMessage(bytes)
    } catch (writeError) {
      if (!isCurrentSession(sessionId)) {
        throw new NfcCancelledError()
      }
      releaseTagSession(sessionId)
      const sessionError = toNfcSessionError(writeError)
      if (sessionError instanceof NfcCancelledError) {
        throw sessionError
      }
      throw new Error(getVerboseError(writeError, 'Failed to write NFC tag'), {
        cause: writeError
      })
    }

    releaseTagSession(sessionId)
  }

  function stopActiveTransfer() {
    setIsEmitting(false)
    hceCancelRef.current?.()
    if (!tagRequestActiveRef.current) {
      return Promise.resolve()
    }
    tagRequestActiveRef.current = false
    return cancelNfcTechnologyRequest()
  }

  async function emitNFCTag(
    data: string,
    options: EmitNfcOptions = {}
  ): Promise<NfcTransferStats | undefined> {
    const sessionId = beginSession()
    void stopActiveTransfer()
    const status = await getNfcAdapterStatus()
    if (!isCurrentSession(sessionId)) {
      throw new NfcCancelledError()
    }
    if (!status.isSupported) {
      throw new Error('NFC is not available on this device')
    }
    if (!status.isEnabled) {
      throw new NfcDisabledError()
    }

    // A tag or hardware signer cannot read a phone acting as a card, so
    // emulation only runs when the caller asks for it.
    const mode = options.mode ?? 'tag'
    const shouldUseHce =
      mode === 'hce' || (mode === 'auto' && canUseAndroidHce())

    if (!shouldUseHce) {
      await emitToPhysicalTag(data, sessionId)
      return undefined
    }

    // The background handler only stops emulation that is already running.
    if (AppState.currentState === 'background') {
      throw new NfcCancelledError()
    }

    return emitViaHce(data, options)
  }

  async function cancelNFCScan() {
    sessionRef.current += 1
    await stopActiveTransfer()
  }

  return {
    cancelNFCScan,
    emitNFCTag,
    isAvailable,
    isEmitting,
    isEnabled,
    isHardwareSupported,
    isHceSupported,
    progress
  }
}
