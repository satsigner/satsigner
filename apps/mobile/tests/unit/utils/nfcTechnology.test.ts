import { NfcTech } from 'react-native-nfc-manager'

import { NfcCancelledError } from '@/utils/nfcError'
import {
  cancelNfcTechnologyRequest,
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
    const nativeRequest = Promise.withResolvers<NfcTech | null>()
    mockRequestTechnology.mockReturnValueOnce(nativeRequest.promise)

    const request = requestNfcTechnology(NfcTech.Ndef).catch(
      (error: unknown) => error
    )
    await flushPromises()
    await cancelNfcTechnologyRequest()

    expect(mockCancelTechnologyRequest).toHaveBeenCalledTimes(2)
    nativeRequest.reject(new Error('cancelled'))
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
