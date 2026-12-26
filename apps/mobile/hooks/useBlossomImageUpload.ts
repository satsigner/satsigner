import { useState } from 'react'
import { Alert } from 'react-native'
import { toast } from 'sonner-native'

import {
  pickImageForUpload,
  readImageFile,
  uploadToBlossom
} from '@/api/blossom'
import { t } from '@/locales'
import { stripImageMetadata } from '@/utils/imageMetadata'

type PickedImage = NonNullable<Awaited<ReturnType<typeof pickImageForUpload>>>
type UploadTarget = { nsec: string; serverUrl: string }

function confirmUploadWithHiddenData(): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      t('nostrIdentity.profile.hiddenDataTitle'),
      t('nostrIdentity.profile.hiddenDataMessage'),
      [
        {
          onPress: () => resolve(false),
          style: 'cancel',
          text: t('common.cancel')
        },
        {
          onPress: () => resolve(true),
          text: t('nostrIdentity.profile.hiddenDataUpload')
        }
      ],
      { cancelable: false }
    )
  })
}

/** The server is public, so hidden data such as the location is removed first. */
async function uploadPickedImage(
  { mimeType, uri }: PickedImage,
  target: UploadTarget
): Promise<string | null> {
  const original = await readImageFile(uri)
  const cleaned = stripImageMetadata(original)
  if (!cleaned && !(await confirmUploadWithHiddenData())) {
    return null
  }
  return uploadToBlossom({
    ...target,
    fileBytes: cleaned ?? original,
    mimeType
  })
}

async function uploadPickedImageWithToast(
  picked: PickedImage,
  target: UploadTarget
) {
  try {
    const url = await uploadPickedImage(picked, target)
    if (url) {
      toast.success(t('nostrIdentity.profile.uploadSuccess'))
    }
    return url
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : t('nostrIdentity.profile.uploadError')
    toast.error(`${t('nostrIdentity.profile.uploadError')}: ${message}`)
    return null
  }
}

function useBlossomImageUpload(nsec: string) {
  const [isUploading, setIsUploading] = useState(false)

  async function upload(serverUrl: string): Promise<string | null> {
    const picked = await pickImageForUpload()
    if (!picked) {
      return null
    }

    setIsUploading(true)
    const url = await uploadPickedImageWithToast(picked, { nsec, serverUrl })
    setIsUploading(false)
    return url
  }

  return { isUploading, upload }
}

export default useBlossomImageUpload
