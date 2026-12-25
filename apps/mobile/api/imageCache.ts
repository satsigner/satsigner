import { Image } from 'react-native'

export async function isImageCached(uri: string | undefined) {
  if (!uri) {
    return false
  }
  try {
    const cached = await Image.queryCache([uri])
    return Object.keys(cached).length > 0
  } catch {
    return false
  }
}
