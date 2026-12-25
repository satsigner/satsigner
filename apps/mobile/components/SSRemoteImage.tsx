import { useRef } from 'react'
import { Image } from 'react-native'
import type { ImageErrorEvent, ImageLoadEvent, ImageProps } from 'react-native'

import { useImageNetworkLog } from '@/hooks/useImageNetworkLog'
import type { NetworkEvent } from '@/types/models/NetworkLog'

type SSRemoteImageProps = Omit<
  ImageProps,
  'onError' | 'onLoadStart' | 'source'
> & {
  event?: NetworkEvent
  uri: string | undefined
}

async function isImageCached(uri: string | undefined) {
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

/** React Native image from a remote host, recorded in the network log. */
function SSRemoteImage({
  event = 'nostrImageFetch',
  onLoad,
  uri,
  ...props
}: SSRemoteImageProps) {
  const networkLog = useImageNetworkLog(uri, event)

  // The load event does not tell a cache hit, and a finished download is in the
  // cache too, so the cache is asked as the load starts.
  const cachedRef = useRef(Promise.resolve(false))

  function handleLoadStart() {
    cachedRef.current = isImageCached(uri)
    networkLog.onLoadStart()
  }

  async function logLoad() {
    if (await cachedRef.current) {
      networkLog.onLoadFromCache()
      return
    }
    networkLog.onLoad()
  }

  function handleLoad(loadEvent: ImageLoadEvent) {
    void logLoad()
    onLoad?.(loadEvent)
  }

  function handleError({ nativeEvent }: ImageErrorEvent) {
    networkLog.onError(String(nativeEvent.error))
  }

  return (
    <Image
      {...props}
      onError={handleError}
      onLoad={handleLoad}
      onLoadStart={handleLoadStart}
      source={{ uri }}
    />
  )
}

export default SSRemoteImage
