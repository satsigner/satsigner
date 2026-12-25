import { useRef } from 'react'

import { NETWORK_RESULT_CANCELLED } from '@/constants/networkLog'
import { useMountEffect } from '@/hooks/useMountEffect'
import type { NetworkEvent } from '@/types/models/NetworkLog'
import { startNetworkEntry } from '@/api/networkLog/recorder'
import type { FinishNetworkEntry } from '@/types/models/NetworkLog'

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

  function onLoad() {
    finishRef.current?.({ ok: true })
  }

  /** The image came from the device, so nothing was requested. */
  function onLoadFromCache() {
    finishRef.current?.(null)
  }

  /**
   * For views that report a load before knowing where it came from. The load is
   * over, so a new image or an unmount meanwhile leaves its entry alone.
   */
  async function onLoadFromUnknown(isCached: Promise<boolean>) {
    const finish = finishRef.current
    finishRef.current = null
    finish?.((await isCached) ? null : { ok: true })
  }

  function onError(error?: string) {
    finishRef.current?.({ error, ok: false })
  }

  return { onError, onLoad, onLoadFromCache, onLoadFromUnknown, onLoadStart }
}
