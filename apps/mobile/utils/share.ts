import type { RefObject } from 'react'
import { Platform, Share } from 'react-native'
import type { ViewInstance } from 'react-native'
import { captureRef, releaseCapture } from 'react-native-view-shot'

import { shareExistingFile } from '@/utils/filesystem'

type ShareTextProps = {
  content: string
  dialogTitle?: string
}

export async function shareText({
  content,
  dialogTitle
}: ShareTextProps): Promise<void> {
  try {
    await Share.share(
      { message: content },
      dialogTitle ? { dialogTitle } : undefined
    )
  } catch {
    /* sharing cancelled or unavailable — silently ignored */
  }
}

type ShareImageProps = {
  uri: string
  dialogTitle: string
  mimeType?: string
}

export async function shareImage({
  uri,
  dialogTitle,
  mimeType = 'image/png'
}: ShareImageProps): Promise<void> {
  try {
    await shareExistingFile({ dialogTitle, fileUri: uri, mimeType })
  } catch {
    /* sharing cancelled or unavailable — silently ignored */
  }
}

// Android settles once an app is picked, before that app reads the file.
function releaseSharedCapture(uri: string) {
  if (Platform.OS === 'ios') {
    releaseCapture(uri)
  }
}

type ShareViewAsImageProps = {
  viewRef: RefObject<ViewInstance | null>
  dialogTitle: string
}

export async function shareViewAsImage({
  viewRef,
  dialogTitle
}: ShareViewAsImageProps): Promise<void> {
  if (!viewRef.current) {
    return
  }
  const uri = await captureRef(viewRef, { format: 'png', result: 'tmpfile' })
  await shareImage({ dialogTitle, uri })
  releaseSharedCapture(uri)
}
