import { createElement } from 'react'
import { act, create } from 'react-test-renderer'

import { usePsbtSignatureImport } from '@/hooks/usePsbtSignatureImport'
import { NfcCancelledError, NfcDisabledError } from '@/utils/nfcError'

jest.mock<Partial<typeof import('@/hooks/useClipboardPaste')>>(
  '@/hooks/useClipboardPaste',
  () => ({
    useClipboardPaste: () => ({
      pasteFromClipboard: jest.fn(),
      pasteFromClipboardSilent: jest.fn(),
      pasteFromClipboardWithValidation: jest.fn()
    })
  })
)

const mockReadNFCTag = jest.fn()
const mockCancelNFCScan = jest.fn()
jest.mock<Partial<typeof import('@/hooks/useNFCReader')>>(
  '@/hooks/useNFCReader',
  () => ({
    useNFCReader: () => ({
      cancelNFCScan: mockCancelNFCScan,
      isAvailable: true,
      isEnabled: true,
      isHardwareSupported: true,
      isReading: false,
      readNFCTag: mockReadNFCTag
    })
  })
)

type SignatureImport = ReturnType<typeof usePsbtSignatureImport>

async function renderSignatureImport(
  props: Parameters<typeof usePsbtSignatureImport>[0]
) {
  const hook: { current: SignatureImport | null } = { current: null }
  function Harness() {
    hook.current = usePsbtSignatureImport(props)
    return null
  }
  await act(async () => {
    create(createElement(Harness))
  })
  return hook
}

describe('usePsbtSignatureImport importFromNfc', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('binds the NFC transaction to the PSBT under review', async () => {
    mockReadNFCTag.mockResolvedValue({
      txnRecordPayload: new Uint8Array([0xab, 0xcd])
    })
    const importSignedDataMatchingPsbt = jest.fn(() => true)
    const onNotice = jest.fn()
    const hook = await renderSignatureImport({
      importSignedDataMatchingPsbt,
      onNotice,
      signWithMnemonic: jest.fn()
    })

    await act(async () => {
      await hook.current?.importFromNfc(1)
    })

    expect(importSignedDataMatchingPsbt).toHaveBeenCalledWith(1, 'abcd')
    expect(onNotice).toHaveBeenCalledWith({
      key: 'transaction.preview.nfcImported',
      type: 'success'
    })
  })

  it('does not report success when the binding rejects the data', async () => {
    mockReadNFCTag.mockResolvedValue({
      txnRecordPayload: new Uint8Array([0xab])
    })
    const onNotice = jest.fn()
    const hook = await renderSignatureImport({
      importSignedDataMatchingPsbt: () => false,
      onNotice,
      signWithMnemonic: jest.fn()
    })

    await act(async () => {
      await hook.current?.importFromNfc(0)
    })

    expect(onNotice).not.toHaveBeenCalled()
  })

  it('stays silent when the NFC read is cancelled', async () => {
    mockReadNFCTag.mockRejectedValue(new NfcCancelledError())
    const onNotice = jest.fn()
    const hook = await renderSignatureImport({
      importSignedDataMatchingPsbt: jest.fn(() => true),
      onNotice,
      signWithMnemonic: jest.fn()
    })

    await act(async () => {
      await hook.current?.importFromNfc(0)
    })

    expect(onNotice).not.toHaveBeenCalled()
    expect(hook.current?.nfcScanModalVisible).toBe(false)
  })

  it('asks to turn NFC on when it is switched off', async () => {
    mockReadNFCTag.mockRejectedValue(new NfcDisabledError())
    const onNotice = jest.fn()
    const hook = await renderSignatureImport({
      importSignedDataMatchingPsbt: jest.fn(() => true),
      onNotice,
      signWithMnemonic: jest.fn()
    })

    await act(async () => {
      await hook.current?.importFromNfc(0)
    })

    expect(onNotice).toHaveBeenCalledWith({
      key: 'watchonly.read.nfcTurnOnInSettings',
      type: 'error'
    })
  })

  it('reports other NFC read failures', async () => {
    mockReadNFCTag.mockRejectedValue(new Error('tag lost'))
    const onNotice = jest.fn()
    const hook = await renderSignatureImport({
      importSignedDataMatchingPsbt: jest.fn(() => true),
      onNotice,
      signWithMnemonic: jest.fn()
    })

    await act(async () => {
      await hook.current?.importFromNfc(0)
    })

    expect(onNotice).toHaveBeenCalledWith({
      key: 'nfc.error.readFailed',
      type: 'error'
    })
  })

  it('binds a signed transaction text record to the PSBT under review', async () => {
    mockReadNFCTag.mockResolvedValue({
      text: 'x',
      textRecordSignedTxHex: 'abcd'
    })
    const importSignedDataMatchingPsbt = jest.fn(() => true)
    const onNotice = jest.fn()
    const hook = await renderSignatureImport({
      importSignedDataMatchingPsbt,
      onNotice,
      signWithMnemonic: jest.fn()
    })

    await act(async () => {
      await hook.current?.importFromNfc(0)
    })

    expect(importSignedDataMatchingPsbt).toHaveBeenCalledWith(0, 'abcd')
    expect(onNotice).toHaveBeenCalledWith({
      key: 'transaction.preview.nfcImported',
      type: 'success'
    })
  })

  it('cancels a scan that is still starting when the modal closes', async () => {
    mockReadNFCTag.mockReturnValueOnce(
      Promise.withResolvers<undefined>().promise
    )
    const hook = await renderSignatureImport({
      importSignedDataMatchingPsbt: jest.fn(() => true),
      onNotice: jest.fn(),
      signWithMnemonic: jest.fn()
    })
    await act(async () => {
      void hook.current?.importFromNfc(0)
    })
    expect(hook.current?.nfcScanModalVisible).toBe(true)

    act(() => {
      hook.current?.closeNfcScanModal()
    })

    expect(mockCancelNFCScan).toHaveBeenCalledTimes(1)
    expect(hook.current?.nfcScanModalVisible).toBe(false)
  })

  it('reports a tag without signed data', async () => {
    mockReadNFCTag.mockResolvedValue({ text: 'hello' })
    const importSignedDataMatchingPsbt = jest.fn(() => true)
    const onNotice = jest.fn()
    const hook = await renderSignatureImport({
      importSignedDataMatchingPsbt,
      onNotice,
      signWithMnemonic: jest.fn()
    })

    await act(async () => {
      await hook.current?.importFromNfc(0)
    })

    expect(importSignedDataMatchingPsbt).not.toHaveBeenCalled()
    expect(onNotice).toHaveBeenCalledWith({
      key: 'watchonly.read.nfcErrorNoData',
      type: 'error'
    })
  })
})
