import { Image } from 'expo-image'
import type {
  ImageErrorEventData,
  ImageLoadEventData,
  ImageProps
} from 'expo-image'

import { useImageNetworkLog } from '@/hooks/useImageNetworkLog'
import type { NetworkEvent } from '@/types/models/NetworkLog'

type SSCachedImageProps = Omit<
  ImageProps,
  'onError' | 'onLoad' | 'onLoadStart' | 'source'
> & {
  event?: NetworkEvent
  uri: string
}

/** Cached image from a remote host, recorded in the network log. */
function SSCachedImage({
  event = 'nostrImageFetch',
  uri,
  ...props
}: SSCachedImageProps) {
  const networkLog = useImageNetworkLog(uri, event)

  function handleLoad({ cacheType }: ImageLoadEventData) {
    if (cacheType === 'none') {
      networkLog.onLoad()
      return
    }
    networkLog.onLoadFromCache()
  }

  function handleError({ error }: ImageErrorEventData) {
    networkLog.onError(error)
  }

  return (
    <Image
      {...props}
      onError={handleError}
      onLoad={handleLoad}
      onLoadStart={networkLog.onLoadStart}
      source={{ uri }}
    />
  )
}

export default SSCachedImage
