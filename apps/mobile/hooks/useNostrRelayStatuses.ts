import { useSyncExternalStore } from 'react'

import { findNdkForRelays } from '@/api/ndkRegistry'
import {
  getConnectedRelayUrls,
  normalizeRelayUrl,
  subscribeRelayPoolChanges
} from '@/api/nostrRelayHealth'
import type { NostrRelayCheckStatus } from '@/utils/nostrRelayStatus'

const URL_SEPARATOR = ' '

type NostrRelaySyncState = {
  isConnecting: boolean
  isSyncOn: boolean
}

/** Live status of each relay in the pool the account syncs through. */
export function useNostrRelayStatuses(
  relays: string[],
  { isConnecting, isSyncOn }: NostrRelaySyncState
): Record<string, NostrRelayCheckStatus> {
  // Joined so the snapshot stays equal while the same relays are connected.
  const connectedUrls = useSyncExternalStore(subscribeRelayPoolChanges, () =>
    getConnectedRelayUrls(findNdkForRelays(relays)).join(URL_SEPARATOR)
  )
  const connected = new Set(connectedUrls.split(URL_SEPARATOR))

  function getStatus(relay: string): NostrRelayCheckStatus {
    if (!isSyncOn) {
      return 'disconnected'
    }
    if (connected.has(normalizeRelayUrl(relay))) {
      return 'connected'
    }
    return isConnecting ? 'connecting' : 'disconnected'
  }

  return Object.fromEntries(relays.map((relay) => [relay, getStatus(relay)]))
}
