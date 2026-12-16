import { createElement } from 'react'
import { AppState, Platform } from 'react-native'
import { NfcError } from 'react-native-nfc-manager'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { useNFCEmitter } from '@/hooks/useNFCEmitter'
import { useNFCReader } from '@/hooks/useNFCReader'
import { NfcCancelledError, NfcDisabledError } from '@/utils/nfcError'
import type { NativeHceEvent } from '@/utils/nfcHce'
import { encodeTransferEnvelope, NfcIntegrityError } from '@/utils/nfcProtocol'

const hceState: {
  canUse: boolean
  listener: ((event: NativeHceEvent) => void) | null
  payloadBase64: string | null
  ndefBase64: string | null
} = {
  canUse: true,
  listener: null,
  ndefBase64: null,
  payloadBase64: null
}

const mockStartHceEmulation = jest.fn(
  (payloadBase64: string, ndefBase64: string | null) => {
    hceState.payloadBase64 = payloadBase64
    hceState.ndefBase64 = ndefBase64
    return Promise.resolve(true)
  }
)
const mockStopHceEmulation = jest.fn(() => Promise.resolve(true))

jest.mock<typeof import('@/utils/nfcHce')>('@/utils/nfcHce', () => ({
  addHceEventListener: (listener: (event: NativeHceEvent) => void) => {
    hceState.listener = listener
    return {
      remove: () => {
        if (hceState.listener === listener) {
          hceState.listener = null
        }
      }
    }
  },
  canUseAndroidHce: () => hceState.canUse,
  getNfcDeviceCapabilities: jest.fn(),
  openDeviceNfcSettings: jest.fn(),
  startHceEmulation: (
    payloadBase64: string,
    ndefBase64: string | null,
    _hash: number
  ) => mockStartHceEmulation(payloadBase64, ndefBase64),
  stopHceEmulation: () => mockStopHceEmulation()
}))

const mockAdapterStatus = { isEnabled: true, isSupported: true }
jest.mock<typeof import('@/utils/nfcAdapterStatus')>(
  '@/utils/nfcAdapterStatus',
  () => ({ getNfcAdapterStatus: () => Promise.resolve(mockAdapterStatus) })
)

const mockTransceive = jest.fn()
const mockRequestTechnology = jest.fn()
const mockGetTag = jest.fn()
const mockCancelTechnologyRequest = jest.fn()
const mockGetMaxTransceiveLength = jest.fn()
const mockWriteNdefMessage = jest.fn()
const mockSetIsoDepTimeout = jest.fn()

jest.mock<typeof import('react-native-nfc-manager')>(
  'react-native-nfc-manager',
  () => {
    class UserCancelError extends Error {
      name = 'UserCancelError'
    }
    return {
      Ndef: {
        RTD_TEXT: 'T',
        RTD_URI: 'U',
        TNF_WELL_KNOWN: 0x01,
        encodeMessage: () => [0xd1, 0x01, 0x05, 0x54, 0x02, 0x65, 0x6e, 0x61],
        text: { decodePayload: () => 'fallback-ndef-text' },
        textRecord: () => ({}),
        uri: { decodePayload: () => 'bitcoin:bc1quri' }
      },
      NfcAdapter: {
        FLAG_READER_NFC_A: 0x1,
        FLAG_READER_NFC_B: 0x2,
        FLAG_READER_NFC_F: 0x4,
        FLAG_READER_NFC_V: 0x8,
        FLAG_READER_NO_PLATFORM_SOUNDS: 0x1_00
      },
      NfcError: { UserCancel: UserCancelError },
      NfcTech: { IsoDep: 'IsoDep', Ndef: 'Ndef' },
      __esModule: true,
      default: {
        cancelTechnologyRequest: () => mockCancelTechnologyRequest(),
        getMaxTransceiveLength: () => mockGetMaxTransceiveLength(),
        getTag: () => mockGetTag(),
        isoDepHandler: {
          transceive: (bytes: number[]) => mockTransceive(bytes)
        },
        ndefHandler: {
          writeNdefMessage: (bytes: number[]) => mockWriteNdefMessage(bytes)
        },
        requestTechnology: (...args: unknown[]) =>
          mockRequestTechnology(...args),
        setTimeout: (timeoutMs: number) => mockSetIsoDepTimeout(timeoutMs)
      }
    }
  }
)

const INS_SELECT = 0xa4
const INS_READ_CHUNK = 0xb1
const INS_ACK_COMPLETE = 0xb2

function mockSatsignerPeer(wire: Uint8Array) {
  mockRequestTechnology.mockResolvedValue('IsoDep')
  mockTransceive.mockImplementation((apdu: number[]) => {
    const [, ins] = apdu
    if (ins === INS_SELECT) {
      const len = wire.length
      return Promise.resolve([
        0x01,
        0x00,
        (len >>> 24) & 0xff,
        (len >>> 16) & 0xff,
        (len >>> 8) & 0xff,
        len & 0xff,
        0x00,
        0xf0,
        0x01,
        0x02,
        0x03,
        0x04,
        0x90,
        0x00
      ])
    }
    if (ins === INS_READ_CHUNK) {
      const offset =
        apdu[5] * 0x01_00_00_00 + ((apdu[6] << 16) | (apdu[7] << 8) | apdu[8])
      const reqLen = (apdu[9] << 8) | apdu[10]
      const slice = wire.subarray(
        offset,
        Math.min(offset + reqLen, wire.length)
      )
      return Promise.resolve([...slice, 0x90, 0x00])
    }
    if (ins === INS_ACK_COMPLETE) {
      return Promise.resolve([0x90, 0x00])
    }
    return Promise.resolve([0x6a, 0x82])
  })
}

function sentInstructions(): number[] {
  return mockTransceive.mock.calls.map(([apdu]: [number[]]) => apdu[1])
}

function gateChunkReads(text: string) {
  const encoded = encodeTransferEnvelope(text, 'address', { compress: false })
  mockSatsignerPeer(encoded.envelopeBytes)
  const answerPeer = mockTransceive.getMockImplementation()
  const chunkGate = Promise.withResolvers<undefined>()
  mockTransceive.mockImplementation(async (apdu: number[]) => {
    if (apdu[1] === INS_READ_CHUNK) {
      await chunkGate.promise
    }
    return answerPeer?.(apdu)
  })
  return chunkGate
}

function flushPromises(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve)
  })
}

function mockNativeRequestEndedByCancel() {
  const nativeRequest = Promise.withResolvers<string>()
  mockRequestTechnology.mockReturnValueOnce(nativeRequest.promise)
  mockCancelTechnologyRequest.mockImplementationOnce(() => {
    nativeRequest.reject(new NfcError.UserCancel())
    return Promise.resolve()
  })
}

const mountedRenderers: ReactTestRenderer[] = []

async function renderHooks() {
  const refs: {
    emitter: ReturnType<typeof useNFCEmitter> | null
    reader: ReturnType<typeof useNFCReader> | null
  } = { emitter: null, reader: null }

  function Harness() {
    refs.emitter = useNFCEmitter()
    refs.reader = useNFCReader()
    return null
  }
  await act(async () => {
    mountedRenderers.push(create(createElement(Harness)))
  })
  return refs
}

describe('android HCE <-> IsoDep P2P NFC transfer', () => {
  const originalOs = Platform.OS

  beforeEach(() => {
    jest.clearAllMocks()
    mockRequestTechnology.mockReset()
    mockTransceive.mockReset()
    mockGetTag.mockReset()
    mockWriteNdefMessage.mockReset()
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android'
    })
    hceState.canUse = true
    hceState.listener = null
    hceState.payloadBase64 = null
    hceState.ndefBase64 = null
    mockCancelTechnologyRequest.mockResolvedValue(undefined)
    mockGetMaxTransceiveLength.mockResolvedValue(261)
    mockSetIsoDepTimeout.mockResolvedValue(undefined)
  })

  afterEach(() => {
    act(() => {
      for (const renderer of mountedRenderers.splice(0)) {
        renderer.unmount()
      }
    })
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalOs
    })
  })

  it('emits via Android HCE and resolves with stats on transfer_complete', async () => {
    const refs = await renderHooks()
    const payload = 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'

    const emitPromise = refs.emitter?.emitNFCTag(payload, {
      kind: 'address',
      mode: 'hce'
    })
    await act(async () => {
      await Promise.resolve()
    })

    expect(mockStartHceEmulation).toHaveBeenCalledTimes(1)
    expect(hceState.payloadBase64).not.toBeNull()
    expect(hceState.ndefBase64).not.toBeNull()

    await act(async () => {
      hceState.listener?.({
        protocol: 'satsigner',
        totalBytes: 86,
        type: 'reader_selected'
      })
      hceState.listener?.({
        bytesTransferred: 86,
        chunkIndex: 1,
        chunkSize: 86,
        protocol: 'satsigner',
        totalBytes: 86,
        type: 'chunk_sent'
      })
      hceState.listener?.({
        bytesTransferred: 86,
        protocol: 'satsigner',
        totalBytes: 86,
        type: 'transfer_complete'
      })
    })

    const stats = await emitPromise
    expect(stats?.protocol).toBe('satsigner-hce')
    expect(stats?.integrityVerified).toBe(true)
    expect(stats?.rawByteLength).toBe(payload.length)
    expect(mockStopHceEmulation).toHaveBeenCalledWith()
  })

  it('reports a Type 4 NDEF send as uncompressed and unverified', async () => {
    const refs = await renderHooks()
    const compressiblePayload = 'A'.repeat(500)

    const emitPromise = refs.emitter?.emitNFCTag(compressiblePayload, {
      mode: 'hce'
    })
    await act(async () => {
      await Promise.resolve()
    })
    await act(async () => {
      hceState.listener?.({
        protocol: 'ndef',
        totalBytes: 507,
        type: 'reader_selected'
      })
      hceState.listener?.({
        bytesTransferred: 507,
        protocol: 'ndef',
        totalBytes: 507,
        type: 'transfer_complete'
      })
    })

    const stats = await emitPromise
    expect(stats?.protocol).toBe('ndef-t4t')
    expect(stats?.compressed).toBe(false)
    expect(stats?.integrityVerified).toBe(false)
  })

  it('keeps another emitter session running when an idle emitter unmounts', async () => {
    const sender = await renderHooks()
    await renderHooks()
    const idleRenderer = mountedRenderers.pop()

    const pendingSend = sender.emitter
      ?.emitNFCTag('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh', {
        mode: 'hce'
      })
      .catch(() => null)
    await act(async () => {
      await Promise.resolve()
    })
    expect(mockStartHceEmulation).toHaveBeenCalledTimes(1)

    act(() => {
      idleRenderer?.unmount()
    })

    expect(mockStopHceEmulation).not.toHaveBeenCalled()
    expect(sender.emitter?.isEmitting).toBe(true)

    act(() => {
      for (const renderer of mountedRenderers.splice(0)) {
        renderer.unmount()
      }
    })
    await pendingSend
    expect(mockStopHceEmulation).toHaveBeenCalledTimes(1)
  })

  it('keeps another tag send running when an idle hook unmounts', async () => {
    const sender = await renderHooks()
    await renderHooks()
    const idleRenderer = mountedRenderers.pop()
    mockNativeRequestEndedByCancel()

    const tagSend = sender.emitter
      ?.emitNFCTag('70736274ff01', { kind: 'psbt' })
      .catch((error: unknown) => error)
    await act(async () => {
      await Promise.resolve()
    })
    expect(mockRequestTechnology).toHaveBeenCalledTimes(1)

    act(() => {
      idleRenderer?.unmount()
    })

    expect(mockCancelTechnologyRequest).not.toHaveBeenCalled()
    expect(sender.emitter?.isEmitting).toBe(true)

    act(() => {
      for (const renderer of mountedRenderers.splice(0)) {
        renderer.unmount()
      }
    })
    await expect(tagSend).resolves.toBeInstanceOf(NfcCancelledError)
  })

  it.each([
    [
      'fails',
      () => {
        throw new Error('java.io.IOException: Tag was lost')
      },
      expect.any(NfcCancelledError)
    ],
    ['finishes', () => undefined, undefined]
  ])(
    'keeps the new tag send when the replaced write %s late',
    async (_, finishWrite, firstOutcome) => {
      const refs = await renderHooks()
      mockRequestTechnology.mockResolvedValueOnce('Ndef')
      const write = Promise.withResolvers<undefined>()
      mockWriteNdefMessage.mockImplementationOnce(async () => {
        await write.promise
        return finishWrite()
      })
      const firstSend = refs.emitter
        ?.emitNFCTag('70736274ff01', { kind: 'psbt' })
        .catch((error: unknown) => error)
      await act(flushPromises)
      expect(mockWriteNdefMessage).toHaveBeenCalledTimes(1)

      const teardown = Promise.withResolvers<undefined>()
      mockCancelTechnologyRequest.mockReturnValueOnce(teardown.promise)
      const nextRequest = Promise.withResolvers<string>()
      mockRequestTechnology.mockReturnValueOnce(nextRequest.promise)
      const nextSend = refs.emitter
        ?.emitNFCTag('70736274ff01', { kind: 'psbt' })
        .catch((error: unknown) => error)
      await act(async () => {
        write.resolve(undefined)
        await firstSend
        teardown.resolve(undefined)
        await flushPromises()
      })

      await expect(firstSend).resolves.toStrictEqual(firstOutcome)
      expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(1)
      expect(mockRequestTechnology).toHaveBeenCalledTimes(2)
      expect(refs.emitter?.isEmitting).toBe(true)

      await act(async () => {
        const cancel = refs.emitter?.cancelNFCScan()
        nextRequest.reject(new NfcError.UserCancel())
        await Promise.all([nextSend, cancel])
      })
    }
  )

  it('writes to a physical tag unless phone emulation is asked for', async () => {
    const refs = await renderHooks()
    mockRequestTechnology.mockResolvedValueOnce('Ndef')
    mockWriteNdefMessage.mockResolvedValueOnce(undefined)

    await act(async () => {
      await refs.emitter?.emitNFCTag('70736274ff01', { kind: 'psbt' })
    })

    expect(refs.emitter?.isHceSupported).toBe(true)
    expect(mockStartHceEmulation).not.toHaveBeenCalled()
    expect(mockRequestTechnology).toHaveBeenCalledWith('Ndef', undefined)
    expect(mockWriteNdefMessage).toHaveBeenCalledTimes(1)
  })

  it('switches a send from phone emulation to a tag', async () => {
    const refs = await renderHooks()
    mockNativeRequestEndedByCancel()

    const phoneSend = refs.emitter
      ?.emitNFCTag('bc1qtest', { mode: 'hce' })
      .catch((error: unknown) => error)
    await act(async () => {
      await Promise.resolve()
    })
    await act(async () => {
      hceState.listener?.({
        bytesTransferred: 40,
        chunkIndex: 1,
        chunkSize: 40,
        protocol: 'satsigner',
        totalBytes: 86,
        type: 'chunk_sent'
      })
    })
    expect(refs.emitter?.progress?.bytesTransferred).toBe(40)

    await act(async () => {
      void refs.emitter?.cancelNFCScan()
      void refs.emitter
        ?.emitNFCTag('bc1qtest', { mode: 'tag' })
        .catch(() => null)
      await Promise.resolve()
    })

    await expect(phoneSend).resolves.toBeInstanceOf(NfcCancelledError)
    expect(mockStopHceEmulation).toHaveBeenCalledTimes(1)
    expect(mockRequestTechnology).toHaveBeenCalledWith('Ndef', undefined)
    expect(refs.emitter?.isEmitting).toBe(true)
    expect(refs.emitter?.progress).toBeNull()
  })

  it('keeps the new phone send active when the cancelled tag request settles late', async () => {
    const refs = await renderHooks()
    const tagRequest = Promise.withResolvers<string>()
    mockRequestTechnology.mockReturnValueOnce(tagRequest.promise)

    const tagSend = refs.emitter
      ?.emitNFCTag('bc1qtest', { mode: 'tag' })
      .catch((error: unknown) => error)
    await act(async () => {
      await Promise.resolve()
    })
    expect(refs.emitter?.isEmitting).toBe(true)

    await act(async () => {
      void refs.emitter?.cancelNFCScan()
      void refs.emitter
        ?.emitNFCTag('bc1qtest', { mode: 'hce' })
        .catch(() => null)
      await Promise.resolve()
    })
    expect(mockStartHceEmulation).toHaveBeenCalledTimes(1)

    await act(async () => {
      tagRequest.reject(new NfcError.UserCancel())
      await tagSend
    })

    await expect(tagSend).resolves.toBeInstanceOf(NfcCancelledError)
    expect(mockCancelTechnologyRequest).toHaveBeenCalledWith()
    expect(refs.emitter?.isEmitting).toBe(true)
  })

  it('stops emulation when the app goes to the background', async () => {
    const appStateSpy = jest.spyOn(AppState, 'addEventListener')
    const refs = await renderHooks()

    const phoneSend = refs.emitter
      ?.emitNFCTag('bc1qtest', { mode: 'hce' })
      .catch((error: unknown) => error)
    await act(async () => {
      await Promise.resolve()
    })
    expect(mockStartHceEmulation).toHaveBeenCalledTimes(1)

    act(() => {
      for (const [, listener] of appStateSpy.mock.calls) {
        listener('background')
      }
    })

    await expect(phoneSend).resolves.toBeInstanceOf(NfcCancelledError)
    expect(mockStopHceEmulation).toHaveBeenCalledTimes(1)
    expect(refs.emitter?.isEmitting).toBe(false)
  })

  it('clears the sending state when a new send fails to start', async () => {
    const refs = await renderHooks()
    mockNativeRequestEndedByCancel()
    const tagSend = refs.emitter
      ?.emitNFCTag('bc1qtest', { mode: 'tag' })
      .catch((error: unknown) => error)
    await act(async () => {
      await Promise.resolve()
    })
    expect(refs.emitter?.isEmitting).toBe(true)

    mockAdapterStatus.isEnabled = false
    try {
      const nextSend = refs.emitter
        ?.emitNFCTag('bc1qtest', { mode: 'tag' })
        .catch((error: unknown) => error)
      await act(async () => {
        await Promise.all([tagSend, nextSend])
      })
      await expect(nextSend).resolves.toBeInstanceOf(NfcDisabledError)
    } finally {
      mockAdapterStatus.isEnabled = true
    }

    await expect(tagSend).resolves.toBeInstanceOf(NfcCancelledError)
    expect(refs.emitter?.isEmitting).toBe(false)
  })

  it('reports a cancelled send as cancelled when its request then fails', async () => {
    const refs = await renderHooks()
    const tagRequest = Promise.withResolvers<string>()
    mockRequestTechnology.mockReturnValueOnce(tagRequest.promise)
    const tagSend = refs.emitter
      ?.emitNFCTag('bc1qtest', { mode: 'tag' })
      .catch((error: unknown) => error)
    await act(async () => {
      await Promise.resolve()
    })

    await act(async () => {
      const cancel = refs.emitter?.cancelNFCScan()
      tagRequest.reject(new Error('You can only issue one request at a time'))
      await Promise.all([tagSend, cancel])
    })

    await expect(tagSend).resolves.toBeInstanceOf(NfcCancelledError)
  })

  it('does not start emulation while the app is in the background', async () => {
    const refs = await renderHooks()
    const { currentState } = AppState
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      value: 'background'
    })

    try {
      const phoneSend = refs.emitter
        ?.emitNFCTag('bc1qtest', { mode: 'hce' })
        .catch((error: unknown) => error)

      await expect(phoneSend).resolves.toBeInstanceOf(NfcCancelledError)
      expect(mockStartHceEmulation).not.toHaveBeenCalled()
      expect(refs.emitter?.isEmitting).toBe(false)
    } finally {
      Object.defineProperty(AppState, 'currentState', {
        configurable: true,
        value: currentState
      })
    }
  })

  it('stops the running phone send when another send starts', async () => {
    const refs = await renderHooks()

    const firstSend = refs.emitter
      ?.emitNFCTag('bc1qfirst', { mode: 'hce' })
      .catch((error: unknown) => error)
    await act(async () => {
      await Promise.resolve()
    })
    const secondSend = refs.emitter
      ?.emitNFCTag('bc1qsecond', { mode: 'hce' })
      .catch((error: unknown) => error)
    await act(async () => {
      await Promise.resolve()
    })

    await expect(firstSend).resolves.toBeInstanceOf(NfcCancelledError)
    expect(mockStartHceEmulation).toHaveBeenCalledTimes(2)
    expect(mockStopHceEmulation).toHaveBeenCalledTimes(1)
    expect(refs.emitter?.isEmitting).toBe(true)

    await act(async () => {
      await refs.emitter?.cancelNFCScan()
    })

    await expect(secondSend).resolves.toBeInstanceOf(NfcCancelledError)
    expect(mockStopHceEmulation).toHaveBeenCalledTimes(2)
  })

  it('reports a tag write without waiting for the NFC teardown', async () => {
    const refs = await renderHooks()
    const teardown = Promise.withResolvers<undefined>()
    mockRequestTechnology.mockResolvedValueOnce('Ndef')
    mockWriteNdefMessage.mockResolvedValueOnce(undefined)
    mockCancelTechnologyRequest.mockReturnValueOnce(teardown.promise)
    const outcome = { written: false }

    try {
      await act(async () => {
        const tagSend = refs.emitter?.emitNFCTag('70736274ff01', {
          kind: 'psbt'
        })
        await flushPromises()
        outcome.written =
          (await Promise.race([tagSend, 'pending'])) !== 'pending'
      })

      expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(1)
      expect(outcome.written).toBe(true)
      expect(refs.emitter?.isEmitting).toBe(false)
    } finally {
      await act(async () => {
        teardown.resolve(undefined)
        await flushPromises()
      })
    }
  })

  it('does not start emulation when the send is cancelled while starting', async () => {
    const refs = await renderHooks()
    const outcome: { error?: unknown } = {}

    await act(async () => {
      const pendingSend = refs.emitter?.emitNFCTag('bc1qtest', { mode: 'hce' })
      await refs.emitter?.cancelNFCScan()
      await pendingSend?.catch((error: unknown) => {
        outcome.error = error
      })
    })

    expect(outcome.error).toBeInstanceOf(NfcCancelledError)
    expect(mockStartHceEmulation).not.toHaveBeenCalled()
    expect(refs.emitter?.isEmitting).toBe(false)
  })

  it('does not start reader mode when the scan is cancelled while starting', async () => {
    const refs = await renderHooks()
    const outcome: { error?: unknown } = {}

    await act(async () => {
      const pendingScan = refs.reader?.readNFCTag()
      await refs.reader?.cancelNFCScan()
      await pendingScan?.catch((error: unknown) => {
        outcome.error = error
      })
    })

    expect(outcome.error).toBeInstanceOf(NfcCancelledError)
    expect(mockRequestTechnology).not.toHaveBeenCalled()
    expect(refs.reader?.isReading).toBe(false)
  })

  it('stops the running scan when another scan starts', async () => {
    const refs = await renderHooks()
    mockNativeRequestEndedByCancel()
    const firstScan = refs.reader?.readNFCTag().catch((error: unknown) => error)
    await act(async () => {
      await Promise.resolve()
    })
    expect(mockRequestTechnology).toHaveBeenCalledTimes(1)

    const nextRequest = Promise.withResolvers<string>()
    mockRequestTechnology.mockReturnValueOnce(nextRequest.promise)
    const nextScan = refs.reader?.readNFCTag().catch((error: unknown) => error)
    await act(flushPromises)

    await expect(firstScan).resolves.toBeInstanceOf(NfcCancelledError)
    expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(1)
    expect(mockRequestTechnology).toHaveBeenCalledTimes(2)
    expect(refs.reader?.isReading).toBe(true)

    await act(async () => {
      const cancel = refs.reader?.cancelNFCScan()
      nextRequest.reject(new NfcError.UserCancel())
      await Promise.all([nextScan, cancel])
    })
  })

  it.each([
    ['reads', () => ({ ndefMessage: [] })],
    [
      'loses',
      () => {
        throw new Error('java.io.IOException: Tag was lost')
      }
    ]
  ])(
    'keeps the new scan when the replaced scan %s its tag late',
    async (_, finishTagRead) => {
      const refs = await renderHooks()
      mockRequestTechnology.mockResolvedValueOnce('Ndef')
      const lateTag = Promise.withResolvers<undefined>()
      mockGetTag.mockImplementationOnce(async () => {
        await lateTag.promise
        return finishTagRead()
      })
      const firstScan = refs.reader
        ?.readNFCTag({ preferIsoDep: false })
        .catch((error: unknown) => error)
      await act(flushPromises)
      expect(mockGetTag).toHaveBeenCalledTimes(1)

      const teardown = Promise.withResolvers<undefined>()
      mockCancelTechnologyRequest.mockReturnValueOnce(teardown.promise)
      const nextRequest = Promise.withResolvers<string>()
      mockRequestTechnology.mockReturnValueOnce(nextRequest.promise)
      const nextScan = refs.reader
        ?.readNFCTag({ preferIsoDep: false })
        .catch((error: unknown) => error)
      await act(async () => {
        lateTag.resolve(undefined)
        await firstScan
        teardown.resolve(undefined)
        await flushPromises()
      })

      await expect(firstScan).resolves.toBeInstanceOf(NfcCancelledError)
      expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(1)
      expect(mockRequestTechnology).toHaveBeenCalledTimes(2)
      expect(refs.reader?.isReading).toBe(true)

      await act(async () => {
        const cancel = refs.reader?.cancelNFCScan()
        nextRequest.reject(new NfcError.UserCancel())
        await Promise.all([nextScan, cancel])
      })
    }
  )

  it('stops a cancelled IsoDep read before it sends another APDU', async () => {
    const refs = await renderHooks()
    const chunkGate = gateChunkReads('bitcoin:bc1qtest?label='.repeat(80))
    const scan = refs.reader?.readNFCTag().catch((error: unknown) => error)
    await act(flushPromises)
    const sentBeforeCancel = sentInstructions().length

    await act(async () => {
      const cancel = refs.reader?.cancelNFCScan()
      chunkGate.resolve(undefined)
      await Promise.all([scan, cancel])
    })

    await expect(scan).resolves.toBeInstanceOf(NfcCancelledError)
    expect(sentInstructions()).toHaveLength(sentBeforeCancel)
    expect(sentInstructions()).not.toContain(INS_ACK_COMPLETE)
  })

  it('stops an IsoDep read cancelled while it connects before it selects the peer', async () => {
    const refs = await renderHooks()
    const encoded = encodeTransferEnvelope('bitcoin:bc1qtest', 'address', {
      compress: false
    })
    mockSatsignerPeer(encoded.envelopeBytes)
    const timeoutSet = Promise.withResolvers<undefined>()
    mockSetIsoDepTimeout.mockReturnValueOnce(timeoutSet.promise)
    const scan = refs.reader?.readNFCTag().catch((error: unknown) => error)
    await act(flushPromises)
    expect(mockSetIsoDepTimeout).toHaveBeenCalledTimes(1)

    await act(async () => {
      const cancel = refs.reader?.cancelNFCScan()
      timeoutSet.resolve(undefined)
      await Promise.all([scan, cancel])
    })

    await expect(scan).resolves.toBeInstanceOf(NfcCancelledError)
    expect(mockTransceive).not.toHaveBeenCalled()
  })

  it('drops a tag that arrives after the scan was cancelled', async () => {
    const refs = await renderHooks()
    const tagRequest = Promise.withResolvers<string>()
    mockRequestTechnology.mockReturnValueOnce(tagRequest.promise)
    const outcome: { error?: unknown } = {}

    const pendingScan = refs.reader?.readNFCTag().catch((error: unknown) => {
      outcome.error = error
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(mockRequestTechnology).toHaveBeenCalledTimes(1)

    await act(async () => {
      const cancel = refs.reader?.cancelNFCScan()
      tagRequest.resolve('IsoDep')
      await Promise.all([pendingScan, cancel])
    })

    expect(outcome.error).toBeInstanceOf(NfcCancelledError)
    expect(mockTransceive).not.toHaveBeenCalled()
    expect(mockGetTag).not.toHaveBeenCalled()
  })

  it('drops an IsoDep payload that finishes after the scan was cancelled', async () => {
    const refs = await renderHooks()
    const chunkGate = gateChunkReads('bitcoin:bc1qtest')
    const outcome: { error?: unknown; result?: unknown } = {}

    const pendingScan = refs.reader?.readNFCTag().then(
      (result) => {
        outcome.result = result
      },
      (error: unknown) => {
        outcome.error = error
      }
    )
    await act(flushPromises)
    expect(sentInstructions()).toContain(INS_READ_CHUNK)

    await act(async () => {
      await refs.reader?.cancelNFCScan()
      chunkGate.resolve(undefined)
      await pendingScan
    })

    expect(outcome.error).toBeInstanceOf(NfcCancelledError)
    expect(outcome.result).toBeUndefined()
    expect(sentInstructions()).not.toContain(INS_ACK_COMPLETE)
  })

  it('keeps a cancelled IsoDep read from moving the next scan progress', async () => {
    const refs = await renderHooks()
    const chunkGate = gateChunkReads('bitcoin:bc1qtest')
    const firstScan = refs.reader?.readNFCTag().catch((error: unknown) => error)
    await act(flushPromises)
    expect(sentInstructions()).toContain(INS_READ_CHUNK)

    await act(async () => {
      await refs.reader?.cancelNFCScan()
    })
    const nextRequest = Promise.withResolvers<string>()
    mockRequestTechnology.mockReturnValueOnce(nextRequest.promise)
    const nextScan = refs.reader?.readNFCTag().catch((error: unknown) => error)
    await act(flushPromises)
    expect(mockRequestTechnology).toHaveBeenCalledTimes(2)
    expect(refs.reader?.progress).toBeNull()

    await act(async () => {
      chunkGate.resolve(undefined)
      await firstScan
    })

    expect(refs.reader?.progress).toBeNull()

    await act(async () => {
      const cancel = refs.reader?.cancelNFCScan()
      nextRequest.reject(new NfcError.UserCancel())
      await Promise.all([nextScan, cancel])
    })
  })

  it('reports a transfer broken by cancelling as cancelled', async () => {
    const refs = await renderHooks()
    const chunkGate = gateChunkReads('bitcoin:bc1qtest')
    const outcome: { error?: unknown } = {}

    const pendingScan = refs.reader?.readNFCTag().catch((error: unknown) => {
      outcome.error = error
    })
    await act(flushPromises)

    await act(async () => {
      await refs.reader?.cancelNFCScan()
      chunkGate.reject(new Error('java.io.IOException: Tag was lost'))
      await pendingScan
    })

    expect(outcome.error).toBeInstanceOf(NfcCancelledError)
    expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(1)
    expect(refs.reader?.isReading).toBe(false)
  })

  it('reads a multi-chunk Satsigner IsoDep payload and verifies SHA-256', async () => {
    const refs = await renderHooks()
    const largeText = 'bitcoin:bc1qtest?label='.repeat(80)
    const encoded = encodeTransferEnvelope(largeText, 'address', {
      compress: false
    })
    mockSatsignerPeer(encoded.envelopeBytes)

    const result = await act(async () => refs.reader?.readNFCTag())
    expect(result?.text).toBe(largeText)
    expect(result?.stats?.protocol).toBe('satsigner-hce')
    expect(result?.stats?.integrityVerified).toBe(true)
    expect(result?.stats?.chunkCount).toBeGreaterThan(1)
    expect(sentInstructions()).toContain(INS_ACK_COMPLETE)
  })

  it('reports an IsoDep read without waiting for the NFC teardown', async () => {
    const refs = await renderHooks()
    const encoded = encodeTransferEnvelope('bitcoin:bc1qtest', 'address', {
      compress: false
    })
    mockSatsignerPeer(encoded.envelopeBytes)
    const teardown = Promise.withResolvers<undefined>()
    mockCancelTechnologyRequest.mockReturnValueOnce(teardown.promise)
    const outcome = { read: false }

    try {
      await act(async () => {
        const scan = refs.reader?.readNFCTag()
        await flushPromises()
        outcome.read = (await Promise.race([scan, 'pending'])) !== 'pending'
      })

      expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(1)
      expect(outcome.read).toBe(true)
      expect(refs.reader?.isReading).toBe(false)
    } finally {
      await act(async () => {
        teardown.resolve(undefined)
        await flushPromises()
      })
    }
  })

  it('rejects a corrupted payload without acknowledging completion', async () => {
    const refs = await renderHooks()
    const encoded = encodeTransferEnvelope(
      'bitcoin:bc1qtest?label='.repeat(20),
      'address',
      { compress: false }
    )
    const corrupted = new Uint8Array(encoded.envelopeBytes)
    corrupted[corrupted.length - 1] ^= 0xff
    mockSatsignerPeer(corrupted)

    const outcome: { error?: unknown } = {}
    await act(async () => {
      try {
        await refs.reader?.readNFCTag()
      } catch (error) {
        outcome.error = error
      }
    })

    expect(outcome.error).toBeInstanceOf(NfcIntegrityError)
    expect(sentInstructions()).not.toContain(INS_ACK_COMPLETE)
    expect(refs.reader?.isReading).toBe(false)
  })

  it('falls back to NDEF URI decoding when peer does not select Satsigner AID', async () => {
    const refs = await renderHooks()
    mockRequestTechnology.mockResolvedValue('IsoDep')
    mockTransceive.mockResolvedValue([0x6a, 0x82])
    mockGetTag.mockResolvedValue({
      ndefMessage: [
        {
          payload: [0x00, 0x62],
          tnf: 0x01,
          type: 'U'
        }
      ]
    })

    const result = await act(async () => refs.reader?.readNFCTag())
    expect(result?.text).toBe('bitcoin:bc1quri')
    expect(result?.stats?.protocol).toBe('ndef-tag')
  })

  it('keeps polling NFC-F and NFC-V tags in reader mode', async () => {
    const refs = await renderHooks()
    mockRequestTechnology.mockResolvedValue('Ndef')
    mockGetTag.mockResolvedValue({
      ndefMessage: [{ payload: [0x00, 0x62], tnf: 0x01, type: 'U' }]
    })

    await act(async () => refs.reader?.readNFCTag())

    expect(mockRequestTechnology).toHaveBeenCalledWith(['IsoDep', 'Ndef'], {
      isReaderModeEnabled: true,
      readerModeFlags: 0x1 | 0x2 | 0x4 | 0x8 | 0x1_00
    })
  })
})
