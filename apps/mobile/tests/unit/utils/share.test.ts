import type { RefObject } from 'react'
import { Platform, Share } from 'react-native'
import type { View, ViewInstance } from 'react-native'
import { captureRef, releaseCapture } from 'react-native-view-shot'

import { shareExistingFile } from '@/utils/filesystem'
import { shareImage, shareText, shareViewAsImage } from '@/utils/share'

jest.mock<typeof import('@/utils/filesystem')>('@/utils/filesystem', () => ({
  shareExistingFile: jest.fn()
}))

jest.mock<typeof import('react-native')>('react-native', () => ({
  Platform: { OS: 'ios' },
  Share: { share: jest.fn() }
}))

jest.mock<typeof import('react-native-view-shot')>(
  'react-native-view-shot',
  () => ({
    captureRef: jest.fn(),
    releaseCapture: jest.fn()
  })
)

const mockShare = jest.mocked(Share.share)
const mockShareExistingFile = jest.mocked(shareExistingFile)
const mockCaptureRef = jest.mocked(captureRef)
const mockReleaseCapture = jest.mocked(releaseCapture)

describe('shareText', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('shares the message without options when no dialog title is given', async () => {
    mockShare.mockResolvedValueOnce({ action: 'sharedAction' })

    await shareText({ content: 'hello world' })

    expect(mockShare).toHaveBeenCalledWith(
      { message: 'hello world' },
      undefined
    )
  })

  it('passes the dialog title through as share options', async () => {
    mockShare.mockResolvedValueOnce({ action: 'sharedAction' })

    await shareText({ content: 'hello world', dialogTitle: 'Share note' })

    expect(mockShare).toHaveBeenCalledWith(
      { message: 'hello world' },
      { dialogTitle: 'Share note' }
    )
  })

  it('silently ignores a share failure', async () => {
    mockShare.mockRejectedValueOnce(new Error('cancelled'))

    await expect(shareText({ content: 'hello' })).resolves.toBeUndefined()
  })
})

describe('shareImage', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('shares the image file with the default mime type', async () => {
    mockShareExistingFile.mockResolvedValueOnce(undefined)

    await shareImage({ dialogTitle: 'Share QR', uri: 'file:///qr.png' })

    expect(mockShareExistingFile).toHaveBeenCalledWith({
      dialogTitle: 'Share QR',
      fileUri: 'file:///qr.png',
      mimeType: 'image/png'
    })
  })

  it('silently ignores a share failure', async () => {
    mockShareExistingFile.mockRejectedValueOnce(new Error('unavailable'))

    await expect(
      shareImage({ dialogTitle: 'Share QR', uri: 'file:///qr.png' })
    ).resolves.toBeUndefined()
  })
})

function refWithView(
  current: ViewInstance | null
): RefObject<ViewInstance | null> {
  return { current }
}

describe('shareViewAsImage', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('does nothing when the ref has no attached view', async () => {
    await shareViewAsImage({
      dialogTitle: 'Share QR',
      viewRef: refWithView(null)
    })

    expect(mockCaptureRef).not.toHaveBeenCalled()
    expect(mockShareExistingFile).not.toHaveBeenCalled()
  })

  it('captures the view as PNG and shares the resulting file', async () => {
    const view = {} as View
    mockCaptureRef.mockResolvedValueOnce('file:///cache/qr-capture.png')
    mockShareExistingFile.mockResolvedValueOnce(undefined)

    await shareViewAsImage({
      dialogTitle: 'Share QR',
      viewRef: refWithView(view)
    })

    expect(mockCaptureRef).toHaveBeenCalledWith(refWithView(view), {
      format: 'png',
      result: 'tmpfile'
    })
    expect(mockShareExistingFile).toHaveBeenCalledWith({
      dialogTitle: 'Share QR',
      fileUri: 'file:///cache/qr-capture.png',
      mimeType: 'image/png'
    })
  })

  it('propagates a capture failure so the caller can surface it', async () => {
    const view = {} as View
    mockCaptureRef.mockRejectedValueOnce(new Error('capture failed'))

    await expect(
      shareViewAsImage({ dialogTitle: 'Share QR', viewRef: refWithView(view) })
    ).rejects.toThrow('capture failed')
    expect(mockShareExistingFile).not.toHaveBeenCalled()
  })

  it('deletes the captured image once the share sheet closes on iOS', async () => {
    const view = {} as View
    mockCaptureRef.mockResolvedValueOnce('/tmp/ReactNative/qr-capture.png')
    mockShareExistingFile.mockImplementationOnce(() => {
      expect(mockReleaseCapture).not.toHaveBeenCalled()
      return Promise.resolve()
    })

    await shareViewAsImage({
      dialogTitle: 'Share QR',
      viewRef: refWithView(view)
    })

    expect(mockReleaseCapture).toHaveBeenCalledWith(
      '/tmp/ReactNative/qr-capture.png'
    )
  })

  it('leaves the captured image to the picked app on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android')
    const view = {} as View
    mockCaptureRef.mockResolvedValueOnce('file:///cache/qr-capture.png')
    mockShareExistingFile.mockResolvedValueOnce(undefined)

    await shareViewAsImage({
      dialogTitle: 'Share QR',
      viewRef: refWithView(view)
    })

    expect(mockReleaseCapture).not.toHaveBeenCalled()
    jest.restoreAllMocks()
  })

  it('silently ignores a share failure after a successful capture', async () => {
    const view = {} as View
    mockCaptureRef.mockResolvedValueOnce('file:///cache/qr-capture.png')
    mockShareExistingFile.mockRejectedValueOnce(new Error('unavailable'))

    await expect(
      shareViewAsImage({ dialogTitle: 'Share QR', viewRef: refWithView(view) })
    ).resolves.toBeUndefined()
    expect(mockReleaseCapture).toHaveBeenCalledWith(
      'file:///cache/qr-capture.png'
    )
  })
})
