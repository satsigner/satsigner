import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'
import { toast } from 'sonner-native'

import { useNfcModalTransfer } from '@/hooks/useNfcModalTransfer'
import type { NfcWriteTarget } from '@/types/models/Nfc'
import { NfcCancelledError } from '@/utils/nfcError'

const mockEmitter = {
  cancelNFCScan: jest.fn(),
  emitNFCTag: jest.fn(),
  isEmitting: false,
  isEnabled: true,
  isHardwareSupported: true,
  isHceSupported: true,
  progress: null
}
jest.mock<Partial<typeof import('@/hooks/useNFCEmitter')>>(
  '@/hooks/useNFCEmitter',
  () => ({ useNFCEmitter: () => mockEmitter })
)

const mockReader = {
  cancelNFCScan: jest.fn(),
  isEnabled: true,
  isHardwareSupported: true,
  isReading: false,
  progress: null,
  readNFCTag: jest.fn()
}
jest.mock<Partial<typeof import('@/hooks/useNFCReader')>>(
  '@/hooks/useNFCReader',
  () => ({ useNFCReader: () => mockReader })
)

type TransferParams = Parameters<typeof useNfcModalTransfer>[0]
type Transfer = ReturnType<typeof useNfcModalTransfer>

const mountedRenderers: ReactTestRenderer[] = []

function buildParams(overrides: Partial<TransferParams>): TransferParams {
  return {
    dataToWrite: 'bc1qmodaltest',
    defaultWriteTarget: 'hce',
    mode: 'write',
    onClose: jest.fn(),
    onContentRead: jest.fn(),
    payloadKind: 'address',
    visible: true,
    ...overrides
  }
}

async function renderTransfer(overrides: Partial<TransferParams> = {}) {
  const hook: { current: Transfer | null } = { current: null }
  const params = buildParams(overrides)

  function Harness(props: TransferParams) {
    hook.current = useNfcModalTransfer(props)
    return null
  }

  const renderer: { current: ReactTestRenderer | null } = { current: null }
  await act(async () => {
    renderer.current = create(createElement(Harness, params))
  })
  if (renderer.current) {
    mountedRenderers.push(renderer.current)
  }

  async function rerender(next: Partial<TransferParams>) {
    await act(async () => {
      renderer.current?.update(createElement(Harness, { ...params, ...next }))
    })
  }

  return { hook, params, rerender }
}

describe('useNfcModalTransfer', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEmitter.emitNFCTag.mockReset()
    mockReader.readNFCTag.mockReset()
    mockEmitter.cancelNFCScan.mockResolvedValue(undefined)
    mockReader.cancelNFCScan.mockResolvedValue(undefined)
    mockEmitter.isEmitting = false
    mockEmitter.isEnabled = true
    mockEmitter.isHardwareSupported = true
    mockEmitter.isHceSupported = true
    mockReader.isReading = false
  })

  afterEach(() => {
    for (const renderer of mountedRenderers.splice(0)) {
      act(() => {
        renderer.unmount()
      })
    }
  })

  it('starts a send to the default target when shown', async () => {
    mockEmitter.emitNFCTag.mockResolvedValue(undefined)
    const { hook, params } = await renderTransfer()

    expect(mockEmitter.emitNFCTag).toHaveBeenCalledWith('bc1qmodaltest', {
      kind: 'address',
      mode: 'hce'
    })
    expect(hook.current?.canChooseWriteTarget).toBe(true)
    expect(params.onClose).toHaveBeenCalledWith()
    expect(toast.success).toHaveBeenCalledWith(expect.any(String))
  })

  it('writes to a tag when the device cannot act as a card', async () => {
    mockEmitter.isHceSupported = false
    mockEmitter.emitNFCTag.mockResolvedValue(undefined)
    const { hook } = await renderTransfer()

    expect(mockEmitter.emitNFCTag).toHaveBeenCalledWith('bc1qmodaltest', {
      kind: 'address',
      mode: 'tag'
    })
    expect(hook.current?.canChooseWriteTarget).toBe(false)
    expect(hook.current?.activeWriteTarget).toBe('tag')
  })

  it('does not start while NFC is off', async () => {
    mockEmitter.isEnabled = false
    await renderTransfer()

    expect(mockEmitter.emitNFCTag).not.toHaveBeenCalled()
  })

  it('restarts the send on the new target when the user switches', async () => {
    mockEmitter.emitNFCTag.mockReturnValue(
      Promise.withResolvers<undefined>().promise
    )
    const { hook } = await renderTransfer()

    const nextTarget: NfcWriteTarget = 'tag'
    await act(async () => {
      hook.current?.handleWriteTargetChange(nextTarget)
    })

    expect(mockEmitter.cancelNFCScan).toHaveBeenCalledTimes(1)
    expect(mockEmitter.emitNFCTag).toHaveBeenLastCalledWith('bc1qmodaltest', {
      kind: 'address',
      mode: 'tag'
    })
    expect(hook.current?.activeWriteTarget).toBe('tag')
  })

  it('stops a running send when the modal is hidden', async () => {
    mockEmitter.emitNFCTag.mockReturnValue(
      Promise.withResolvers<undefined>().promise
    )
    const { rerender } = await renderTransfer()

    await rerender({ visible: false })

    expect(mockEmitter.cancelNFCScan).toHaveBeenCalledTimes(1)
  })

  it('stays quiet when a send is cancelled', async () => {
    mockEmitter.emitNFCTag.mockRejectedValue(new NfcCancelledError())
    const { params } = await renderTransfer()

    expect(toast.error).not.toHaveBeenCalled()
    expect(params.onClose).not.toHaveBeenCalled()
  })

  it('cancels the send before closing', async () => {
    mockEmitter.emitNFCTag.mockReturnValue(
      Promise.withResolvers<undefined>().promise
    )
    const onClose = jest.fn()
    const { hook } = await renderTransfer({ onClose })

    await act(async () => {
      hook.current?.handleClose()
    })

    expect(mockEmitter.cancelNFCScan).toHaveBeenCalledTimes(1)
    expect(mockReader.cancelNFCScan).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mockEmitter.cancelNFCScan.mock.invocationCallOrder[0]).toBeLessThan(
      onClose.mock.invocationCallOrder[0]
    )
  })

  it('closes without waiting for the NFC teardown', async () => {
    mockEmitter.emitNFCTag.mockReturnValue(
      Promise.withResolvers<undefined>().promise
    )
    mockEmitter.cancelNFCScan.mockReturnValueOnce(
      Promise.withResolvers<undefined>().promise
    )
    const { hook, params } = await renderTransfer()

    await act(async () => {
      hook.current?.handleClose()
    })

    expect(params.onClose).toHaveBeenCalledTimes(1)
  })

  it('passes the scanned text on and closes when reading', async () => {
    mockReader.readNFCTag.mockResolvedValue({ text: 'bc1qscanned' })
    const { params } = await renderTransfer({ mode: 'read' })

    expect(params.onContentRead).toHaveBeenCalledWith('bc1qscanned')
    expect(params.onClose).toHaveBeenCalledWith()
    expect(mockEmitter.emitNFCTag).not.toHaveBeenCalled()
  })

  it('cancels the scan before closing', async () => {
    mockReader.readNFCTag.mockReturnValue(
      Promise.withResolvers<undefined>().promise
    )
    const onClose = jest.fn()
    const { hook } = await renderTransfer({ mode: 'read', onClose })

    await act(async () => {
      hook.current?.handleClose()
    })

    expect(mockReader.cancelNFCScan).toHaveBeenCalledTimes(1)
    expect(mockEmitter.cancelNFCScan).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mockReader.cancelNFCScan.mock.invocationCallOrder[0]).toBeLessThan(
      onClose.mock.invocationCallOrder[0]
    )
  })
})
