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

function SSCachedImage({
  event = 'nostrImageFetch',
  uri,
  ...props
}: SSCachedImageProps) {
  const networkLog = useImageNetworkLog(uri, event)

  function handleLoad({ cacheType }: ImageLoadEventData) {
    void networkLog.onLoad(cacheType !== 'none')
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
