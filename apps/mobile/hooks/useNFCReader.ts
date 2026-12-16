import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Platform } from 'react-native'
import type { AppStateStatus } from 'react-native'
import NfcManager, { Ndef, NfcAdapter, NfcTech } from 'react-native-nfc-manager'
import type { NdefRecord } from 'react-native-nfc-manager'

import {
  NFC_AVAILABILITY_RETRY_MS,
  NFC_ISODEP_TIMEOUT_MS,
  NFC_MAX_ENVELOPE_BYTES,
  NFC_SHORT_APDU_CHUNK_BYTES
} from '@/constants/nfc'
import type {
  NfcChunkMode,
  NFCReadResult,
  NfcTransferProgress
} from '@/types/models/Nfc'
import { getNfcAdapterStatus } from '@/utils/nfcAdapterStatus'
import { NfcCancelledError, NfcDisabledError } from '@/utils/nfcError'
import {
  buildAckCompleteApdu,
  buildReadChunkApdu,
  buildSelectSatsignerAidApdu,
  computeThroughputBytesPerSec,
  decodeTransferEnvelope,
  formatApduStatusWord,
  isApduSuccess,
  parseSelectSatsignerResponse,
  resolveChunkSize,
  stripApduStatus
} from '@/utils/nfcProtocol'
import { toNfcSessionError } from '@/utils/nfcSession'
import {
  cancelNfcTechnologyRequest,
  releaseNfcTechnology,
  requestNfcTechnology
} from '@/utils/nfcTechnology'

export type ReadNfcOptions = {
  chunkMode?: NfcChunkMode
  onLog?: (message: string) => void
  onProgress?: (progress: NfcTransferProgress) => void
  preferIsoDep?: boolean
}

function decodeNdefRecords(records: NdefRecord[]): NFCReadResult | null {
  const result: NFCReadResult = {}

  for (const record of records) {
    const type =
      typeof record.type === 'string'
        ? record.type
        : String.fromCodePoint.apply(null, record.type)

    if (record.tnf === Ndef.TNF_WELL_KNOWN && type === Ndef.RTD_TEXT) {
      const text = Ndef.text.decodePayload(new Uint8Array(record.payload))
      const match = text.match(/Signed Transaction: ([a-f0-9]+)/i)
      if (match && match[1]) {
        ;[, result.textRecordSignedTxHex] = match
        result.text = text
      } else if (!result.text) {
        result.text = text
      }
    } else if (
      record.tnf === Ndef.TNF_WELL_KNOWN &&
      type === Ndef.RTD_URI &&
      Ndef.uri?.decodePayload
    ) {
      const uri = Ndef.uri.decodePayload(new Uint8Array(record.payload))
      if (uri && !result.text) {
        result.text = uri
      }
    } else if (type === 'bitcoin.org:txn') {
      result.txnRecordPayload = new Uint8Array(record.payload)
    }
  }

  if (result.txnRecordPayload || result.textRecordSignedTxHex || result.text) {
    return result
  }
  return null
}

type IsoDepReadSession = {
  isCurrent: () => boolean
  showProgress: (progress: NfcTransferProgress) => void
}

// A cancelled read must not reach a tag a newer scan may now own, nor tell the
// sender the transfer completed.
function stopIfStale(session: IsoDepReadSession) {
  if (!session.isCurrent()) {
    throw new NfcCancelledError()
  }
}

async function readSatsignerIsoDep(
  options: ReadNfcOptions,
  session: IsoDepReadSession
): Promise<NFCReadResult | null> {
  const log = options.onLog
  try {
    await NfcManager.setTimeout?.(NFC_ISODEP_TIMEOUT_MS)
  } catch {
    // Some controllers do not allow changing the default IsoDep timeout.
  }

  stopIfStale(session)
  log?.('Sending SELECT Satsigner AID (F05341545349474E)...')
  const selectResp = await NfcManager.isoDepHandler.transceive(
    buildSelectSatsignerAidApdu()
  )
  const parsedSelect = parseSelectSatsignerResponse(selectResp)
  if (!parsedSelect) {
    log?.(
      `Peer did not select Satsigner AID (SW=${formatApduStatusWord(selectResp)}), falling back to NDEF`
    )
    return null
  }

  if (
    parsedSelect.totalLength <= 0 ||
    parsedSelect.totalLength > NFC_MAX_ENVELOPE_BYTES
  ) {
    throw new Error(
      `Invalid NFC payload size reported by peer: ${parsedSelect.totalLength} bytes`
    )
  }

  const maxTransceiveRef: { value: number | null } = { value: null }
  try {
    if (NfcManager.getMaxTransceiveLength) {
      maxTransceiveRef.value = await NfcManager.getMaxTransceiveLength()
    }
  } catch {
    maxTransceiveRef.value = null
  }

  const chunkMode = options.chunkMode ?? 'auto'
  const activeChunkSizeRef = {
    value: resolveChunkSize(maxTransceiveRef.value, chunkMode)
  }
  log?.(
    `Connected to Satsigner HCE peer: wire=${parsedSelect.totalLength}B, maxTransceive=${String(maxTransceiveRef.value)}, chunk=${activeChunkSizeRef.value}B`
  )

  const buffer = new Uint8Array(parsedSelect.totalLength)
  const startedAt = Date.now()
  const cursor = { chunkIndex: 0, offset: 0 }

  while (cursor.offset < parsedSelect.totalLength) {
    stopIfStale(session)
    const remaining = parsedSelect.totalLength - cursor.offset
    const reqLen = Math.min(activeChunkSizeRef.value, remaining)
    const readApdu = buildReadChunkApdu(cursor.offset, reqLen)

    const responseRef: { bytes: number[] | null } = { bytes: null }
    try {
      responseRef.bytes = await NfcManager.isoDepHandler.transceive(readApdu)
    } catch (chunkError) {
      if (
        cursor.chunkIndex === 0 &&
        activeChunkSizeRef.value > NFC_SHORT_APDU_CHUNK_BYTES
      ) {
        log?.(
          `Extended APDU failed at ${activeChunkSizeRef.value}B, retrying with ${NFC_SHORT_APDU_CHUNK_BYTES}B short APDUs`
        )
        activeChunkSizeRef.value = NFC_SHORT_APDU_CHUNK_BYTES
        continue
      }
      throw chunkError
    }

    const response = responseRef.bytes
    if (!response || !isApduSuccess(response)) {
      throw new Error(
        `NFC chunk read failed at offset ${cursor.offset} (SW=${formatApduStatusWord(response ?? [])})`
      )
    }

    const chunk = stripApduStatus(response)
    if (chunk.length === 0) {
      throw new Error(
        `NFC peer returned empty chunk at offset ${cursor.offset}`
      )
    }

    buffer.set(chunk, cursor.offset)
    cursor.offset += chunk.length
    cursor.chunkIndex += 1

    const nextProgress: NfcTransferProgress = {
      bytesTransferred: cursor.offset,
      chunkIndex: cursor.chunkIndex,
      chunkSize: chunk.length,
      elapsedMs: Date.now() - startedAt,
      protocol: 'satsigner-hce',
      totalBytes: parsedSelect.totalLength
    }
    session.showProgress(nextProgress)
    options.onProgress?.(nextProgress)
  }

  const elapsedMs = Math.max(1, Date.now() - startedAt)
  const decoded = decodeTransferEnvelope(buffer)

  stopIfStale(session)
  try {
    await NfcManager.isoDepHandler.transceive(buildAckCompleteApdu())
  } catch {
    // Best-effort ACK; full payload is already received and verified.
  }

  log?.(
    `Verified SHA-256 ${decoded.sha256Hex.slice(0, 16)}... (${decoded.rawByteLength}B raw, ${decoded.wireByteLength}B wire, ${elapsedMs}ms)`
  )

  return {
    rawBytes: decoded.dataBytes,
    stats: {
      chunkCount: cursor.chunkIndex,
      chunkSize: activeChunkSizeRef.value,
      compressed: decoded.compressed,
      elapsedMs,
      integrityVerified: true,
      kind: decoded.kind,
      maxTransceiveLength: maxTransceiveRef.value,
      protocol: 'satsigner-hce',
      rawByteLength: decoded.rawByteLength,
      sha256Hex: decoded.sha256Hex,
      throughputBytesPerSec: computeThroughputBytesPerSec(
        decoded.wireByteLength,
        elapsedMs
      ),
      wireByteLength: decoded.wireByteLength
    },
    text: decoded.text
  }
}

function getIsoDepReaderModeFlags(): number | undefined {
  if (NfcAdapter?.FLAG_READER_NFC_A === undefined) {
    return undefined
  }
  return (
    NfcAdapter.FLAG_READER_NFC_A |
    NfcAdapter.FLAG_READER_NFC_B |
    NfcAdapter.FLAG_READER_NFC_F |
    NfcAdapter.FLAG_READER_NFC_V |
    NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS
  )
}

export function useNFCReader() {
  const [isSupported, setIsSupported] = useState(false)
  const [isEnabled, setIsEnabled] = useState(false)
  const [isReading, setIsReading] = useState(false)
  const [progress, setProgress] = useState<NfcTransferProgress | null>(null)

  const sessionRef = useRef(0)
  const readRequestActiveRef = useRef(false)

  const isHardwareSupported = isSupported
  const isAvailable = isSupported && isEnabled

  const checkNFCAvailability = useCallback(async () => {
    const status = await getNfcAdapterStatus()
    setIsSupported(status.isSupported)
    setIsEnabled(status.isEnabled)
  }, [])

  useEffect(() => {
    checkNFCAvailability()

    const retryTimer = setTimeout(() => {
      checkNFCAvailability()
    }, NFC_AVAILABILITY_RETRY_MS)

    const onAppState = (next: AppStateStatus) => {
      if (next === 'active') {
        checkNFCAvailability()
      }
    }
    const appSub = AppState.addEventListener('change', onAppState)

    return () => {
      clearTimeout(retryTimer)
      appSub.remove()
      sessionRef.current += 1
      if (readRequestActiveRef.current) {
        void cancelNfcTechnologyRequest()
      }
    }
  }, [checkNFCAvailability])

  function isCurrentSession(sessionId: number) {
    return sessionRef.current === sessionId
  }

  function endReading(sessionId: number) {
    if (!isCurrentSession(sessionId)) {
      return
    }
    readRequestActiveRef.current = false
    setIsReading(false)
  }

  function showSessionProgress(
    progress: NfcTransferProgress,
    sessionId: number
  ) {
    if (isCurrentSession(sessionId)) {
      setProgress(progress)
    }
  }

  // Closing the scan breaks the link, so a failure after a cancel is the
  // cancel, not a read error to show the user.
  function toReadSessionError(error: unknown, sessionId: number) {
    return isCurrentSession(sessionId)
      ? toNfcSessionError(error)
      : new NfcCancelledError()
  }

  async function requestTechnologyOrEndReading(
    useIsoDep: boolean,
    sessionId: number
  ): Promise<NfcTech | null> {
    const readerModeFlags = useIsoDep ? getIsoDepReaderModeFlags() : undefined
    try {
      if (useIsoDep) {
        return await requestNfcTechnology([NfcTech.IsoDep, NfcTech.Ndef], {
          isReaderModeEnabled: true,
          readerModeFlags
        })
      }
      return await requestNfcTechnology(NfcTech.Ndef)
    } catch (requestError) {
      endReading(sessionId)
      throw toReadSessionError(requestError, sessionId)
    }
  }

  // The cancel that ended a stale scan already closed its link, and a newer
  // scan may own the NFC request by now.
  async function releaseCurrentSession(sessionId: number) {
    if (!isCurrentSession(sessionId)) {
      return
    }
    await releaseNfcTechnology()
  }

  async function readIsoDepOrEndReading(
    options: ReadNfcOptions,
    sessionId: number
  ) {
    try {
      return await readSatsignerIsoDep(options, {
        isCurrent: () => isCurrentSession(sessionId),
        showProgress: (progress) => {
          showSessionProgress(progress, sessionId)
        }
      })
    } catch (isoDepError) {
      await releaseCurrentSession(sessionId)
      endReading(sessionId)
      throw toReadSessionError(isoDepError, sessionId)
    }
  }

  async function getTagOrCloseSessionAndEndReading(sessionId: number) {
    try {
      return await NfcManager.getTag()
    } catch (tagError) {
      await releaseCurrentSession(sessionId)
      endReading(sessionId)
      throw toReadSessionError(tagError, sessionId)
    }
  }

  async function readNFCTag(
    options: ReadNfcOptions = {}
  ): Promise<NFCReadResult | null> {
    sessionRef.current += 1
    const sessionId = sessionRef.current
    void stopActiveRead()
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

    readRequestActiveRef.current = true
    setIsReading(true)
    setProgress(null)

    const useIsoDep =
      options.preferIsoDep !== false &&
      Platform.OS === 'android' &&
      Boolean(NfcTech.IsoDep) &&
      Boolean(NfcManager.isoDepHandler?.transceive)

    const matchedTech = await requestTechnologyOrEndReading(
      useIsoDep,
      sessionId
    )

    // A tag can arrive just before the cancel, which then closes its link.
    if (!isCurrentSession(sessionId)) {
      throw new NfcCancelledError()
    }

    if (useIsoDep && matchedTech === NfcTech.IsoDep) {
      const isoDepResult = await readIsoDepOrEndReading(options, sessionId)
      if (isoDepResult) {
        if (!isCurrentSession(sessionId)) {
          throw new NfcCancelledError()
        }
        endReading(sessionId)
        void releaseNfcTechnology()
        return isoDepResult
      }
    }

    const startedAt = Date.now()
    const tag = await getTagOrCloseSessionAndEndReading(sessionId)
    if (!isCurrentSession(sessionId)) {
      throw new NfcCancelledError()
    }
    endReading(sessionId)
    void releaseNfcTechnology()

    if (!tag?.ndefMessage?.length) {
      return null
    }

    const decoded = decodeNdefRecords(tag.ndefMessage)
    if (!decoded) {
      return null
    }

    const elapsedMs = Math.max(1, Date.now() - startedAt)
    const byteLength = decoded.text
      ? Buffer.byteLength(decoded.text, 'utf8')
      : (decoded.txnRecordPayload?.length ?? 0)

    return {
      ...decoded,
      stats: {
        chunkCount: 1,
        chunkSize: byteLength,
        compressed: false,
        elapsedMs,
        integrityVerified: false,
        kind: 'text',
        maxTransceiveLength: null,
        protocol: 'ndef-tag',
        rawByteLength: byteLength,
        sha256Hex: null,
        throughputBytesPerSec: computeThroughputBytesPerSec(
          byteLength,
          elapsedMs
        ),
        wireByteLength: byteLength
      }
    }
  }

  function stopActiveRead() {
    setIsReading(false)
    if (!readRequestActiveRef.current) {
      return Promise.resolve()
    }
    readRequestActiveRef.current = false
    return cancelNfcTechnologyRequest()
  }

  async function cancelNFCScan() {
    sessionRef.current += 1
    await stopActiveRead()
  }

  return {
    cancelNFCScan,
    isAvailable,
    isEnabled,
    isHardwareSupported,
    isReading,
    progress,
    readNFCTag
  }
}
