import { useRef } from 'react'

import { startNetworkEntry } from '@/api/networkLog/recorder'
import { NETWORK_RESULT_CANCELLED } from '@/constants/networkLog'
import { useMountEffect } from '@/hooks/useMountEffect'
import type {
  FinishNetworkEntry,
  NetworkEvent
} from '@/types/models/NetworkLog'

/**
 * Image and video views load natively, out of sight of the fetch log. These
 * handlers log the load from the events the view reports.
 */
export function useImageNetworkLog(
  uri: string | undefined,
  event: NetworkEvent
) {
  const finishRef = useRef<FinishNetworkEntry | null>(null)

  // Views report nothing once unmounted or given another image.
  function cancel() {
    finishRef.current?.(NETWORK_RESULT_CANCELLED)
  }

  useMountEffect(() => cancel)

  function onLoadStart() {
    cancel()
    if (uri) {
      finishRef.current = startNetworkEntry({
        event,
        method: 'GET',
        source: 'native',
        url: uri
      })
    }
  }

  async function onLoad(isFromCache: boolean | Promise<boolean> = false) {
    // Taken first: the load is over, so a new image or an unmount during the
    // wait must not touch its entry.
    const finish = finishRef.current
    finishRef.current = null
    finish?.((await isFromCache) ? null : { ok: true })
  }

  function onError(error?: string) {
    finishRef.current?.({ error, ok: false })
  }

  return { onError, onLoad, onLoadStart }
}
