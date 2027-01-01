import { requireNativeModule } from 'expo-modules-core'
import { Platform } from 'react-native'

type SafSaveNative = {
  copyDocument(
    sourceUri: string,
    filename: string,
    mimeType: string
  ): Promise<boolean>
  saveDocument(
    filename: string,
    mimeType: string,
    contents: string
  ): Promise<boolean>
}

export function copyDocument(
  sourceUri: string,
  filename: string,
  mimeType: string
): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return Promise.reject(
      new Error('Save to file is only available on Android')
    )
  }
  const native = requireNativeModule<SafSaveNative>('SafSave')
  return native.copyDocument(sourceUri, filename, mimeType)
}

export function saveDocument(
  filename: string,
  mimeType: string,
  contents: string
): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return Promise.reject(
      new Error('Save to file is only available on Android')
    )
  }
  const native = requireNativeModule<SafSaveNative>('SafSave')
  return native.saveDocument(filename, mimeType, contents)
}
