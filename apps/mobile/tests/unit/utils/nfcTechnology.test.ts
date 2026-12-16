import { NfcTech } from 'react-native-nfc-manager'

import { NFC_CANCEL_SWEEP_ATTEMPTS } from '@/constants/nfc'
import { NfcCancelledError } from '@/utils/nfcError'
import {
  cancelNfcTechnologyRequest,
  releaseNfcTechnology,
  requestNfcTechnology
} from '@/utils/nfcTechnology'

const mockRequestTechnology = jest.fn()
const mockCancelTechnologyRequest = jest.fn()
jest.mock<typeof import('react-native-nfc-manager')>(
  'react-native-nfc-manager',
  () => ({
    NfcTech: { Ndef: 'Ndef' },
    __esModule: true,
    default: {
      cancelTechnologyRequest: () => mockCancelTechnologyRequest(),
      requestTechnology: (...args: unknown[]) => mockRequestTechnology(...args)
    }
  })
)

function flushPromises(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve)
  })
}

function mockRequestRegisteringLate() {
  const nativeRequest = Promise.withResolvers<NfcTech | null>()
  const native = { registered: false }
  mockRequestTechnology.mockReturnValueOnce(nativeRequest.promise)
  mockCancelTechnologyRequest.mockImplementation(() => {
    if (native.registered) {
      nativeRequest.reject(new Error('cancelled'))
    }
    return Promise.resolve()
  })
  return native
}

describe('nfcTechnology', () => {
  beforeEach(() => {
    mockRequestTechnology.mockReset()
    mockCancelTechnologyRequest.mockReset()
    mockRequestTechnology.mockResolvedValue(NfcTech.Ndef)
    mockCancelTechnologyRequest.mockResolvedValue(undefined)
  })

  it('waits for the last cancel to finish before requesting again', async () => {
    const teardown = Promise.withResolvers<undefined>()
    mockCancelTechnologyRequest.mockReturnValueOnce(teardown.promise)

    const cancel = cancelNfcTechnologyRequest()
    const request = requestNfcTechnology(NfcTech.Ndef)
    await flushPromises()
    expect(mockRequestTechnology).not.toHaveBeenCalled()

    teardown.resolve(undefined)
    await expect(request).resolves.toBe(NfcTech.Ndef)
    await cancel
    expect(mockRequestTechnology).toHaveBeenCalledTimes(1)
  })

  it('ends a request still waiting when another cancel arrives', async () => {
    const teardown = Promise.withResolvers<undefined>()
    mockCancelTechnologyRequest.mockReturnValueOnce(teardown.promise)

    const firstCancel = cancelNfcTechnologyRequest()
    const request = requestNfcTechnology(NfcTech.Ndef)
    const secondCancel = cancelNfcTechnologyRequest()
    teardown.resolve(undefined)

    await expect(request).rejects.toBeInstanceOf(NfcCancelledError)
    await Promise.all([firstCancel, secondCancel])
    expect(mockRequestTechnology).not.toHaveBeenCalled()
  })

  it('cancels again when the request registers after the first cancel', async () => {
    const native = mockRequestRegisteringLate()

    const request = requestNfcTechnology(NfcTech.Ndef).catch(
      (error: unknown) => error
    )
    await flushPromises()
    const cancel = cancelNfcTechnologyRequest()
    await flushPromises()
    native.registered = true
    await cancel

    await expect(request).resolves.toBeInstanceOf(Error)
    expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(2)
  })

  it('keeps a waiting request when a finished session releases', async () => {
    const releaseTeardown = Promise.withResolvers<undefined>()
    mockCancelTechnologyRequest.mockReturnValueOnce(releaseTeardown.promise)

    const request = requestNfcTechnology(NfcTech.Ndef)
    const release = releaseNfcTechnology()
    await flushPromises()
    expect(mockRequestTechnology).not.toHaveBeenCalled()

    releaseTeardown.resolve(undefined)
    await expect(request).resolves.toBe(NfcTech.Ndef)
    await release
  })

  it('closes a request that a tag reaches before its cancel lands', async () => {
    const nativeRequest = Promise.withResolvers<NfcTech | null>()
    mockRequestTechnology.mockReturnValueOnce(nativeRequest.promise)

    const request = requestNfcTechnology(NfcTech.Ndef).catch(
      (error: unknown) => error
    )
    await flushPromises()
    const cancel = cancelNfcTechnologyRequest()
    nativeRequest.resolve(NfcTech.Ndef)

    await expect(request).resolves.toBeInstanceOf(NfcCancelledError)
    await cancel
    expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(2)
  })

  it('waits for every cancel to finish before requesting again', async () => {
    const registeringRequest = Promise.withResolvers<NfcTech | null>()
    mockRequestTechnology.mockReturnValueOnce(registeringRequest.promise)
    const request = requestNfcTechnology(NfcTech.Ndef).catch(
      (error: unknown) => error
    )
    await flushPromises()

    const firstCancel = cancelNfcTechnologyRequest()
    const secondCancel = cancelNfcTechnologyRequest()
    await flushPromises()
    const listenerTeardown = Promise.withResolvers<undefined>()
    mockCancelTechnologyRequest.mockImplementationOnce(() => {
      registeringRequest.reject(new Error('cancelled'))
      return listenerTeardown.promise
    })
    await secondCancel

    const nextRequest = requestNfcTechnology(NfcTech.Ndef)
    await flushPromises()
    expect(mockRequestTechnology).toHaveBeenCalledTimes(1)

    listenerTeardown.resolve(undefined)
    await expect(nextRequest).resolves.toBe(NfcTech.Ndef)
    await Promise.all([firstCancel, request])
  })

  it('stops cancelling a request that never registers', async () => {
    const native = mockRequestRegisteringLate()

    const request = requestNfcTechnology(NfcTech.Ndef).catch(
      (error: unknown) => error
    )
    await flushPromises()
    await cancelNfcTechnologyRequest()

    expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(
      NFC_CANCEL_SWEEP_ATTEMPTS + 1
    )
    native.registered = true
    await cancelNfcTechnologyRequest()
    await request
  })

  it('cancels once when the cancel ends the request', async () => {
    const nativeRequest = Promise.withResolvers<NfcTech | null>()
    mockRequestTechnology.mockReturnValueOnce(nativeRequest.promise)
    mockCancelTechnologyRequest.mockImplementationOnce(() => {
      nativeRequest.reject(new Error('cancelled'))
      return Promise.resolve()
    })

    const request = requestNfcTechnology(NfcTech.Ndef).catch(
      (error: unknown) => error
    )
    await flushPromises()
    await cancelNfcTechnologyRequest()
    await request

    expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(1)
  })
})
