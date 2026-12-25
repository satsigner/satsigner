import { useRef } from 'react'

import type { NetworkEvent } from '@/types/models/NetworkLog'
import { startNetworkEntry } from '@/utils/networkLog'

/**
 * Image views load natively, out of sight of the fetch log. These handlers
 * log the load from the events the view reports.
 */
export function useImageNetworkLog(
  uri: string | undefined,
  event: NetworkEvent
) {
  const finishRef = useRef<ReturnType<typeof startNetworkEntry> | null>(null)

  function onLoadStart() {
    if (uri) {
      finishRef.current = startNetworkEntry({
        event,
        method: 'GET',
        source: 'native',
        url: uri
      })
    }
  }

  function onLoad() {
    finishRef.current?.({ ok: true })
  }

  /** The image came from the device, so nothing was requested. */
  function onLoadFromCache() {
    finishRef.current?.(null)
  }

  function onError(error: string) {
    finishRef.current?.({ error, ok: false })
  }

  return { onError, onLoad, onLoadFromCache, onLoadStart }
}
