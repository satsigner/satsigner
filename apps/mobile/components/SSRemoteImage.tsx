import { useRef } from 'react'
import { Image } from 'react-native'
import type { ImageErrorEvent, ImageLoadEvent, ImageProps } from 'react-native'

import { isImageCached } from '@/api/imageCache'
import { useImageNetworkLog } from '@/hooks/useImageNetworkLog'
import type { NetworkEvent } from '@/types/models/NetworkLog'

type SSRemoteImageProps = Omit<
  ImageProps,
  'onError' | 'onLoadStart' | 'source'
> & {
  event?: NetworkEvent
  uri: string | undefined
}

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

  function handleLoad(loadEvent: ImageLoadEvent) {
    void networkLog.onLoad(cachedRef.current)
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
