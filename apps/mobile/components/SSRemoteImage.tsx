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

/** React Native image from a remote host, recorded in the network log. */
function SSRemoteImage({
  event = 'nostrImageFetch',
  onLoad,
  uri,
  ...props
}: SSRemoteImageProps) {
  const networkLog = useImageNetworkLog(uri, event)

  function handleLoad(loadEvent: ImageLoadEvent) {
    networkLog.onLoad()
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
      onLoadStart={networkLog.onLoadStart}
      source={{ uri }}
    />
  )
}

export default SSRemoteImage
