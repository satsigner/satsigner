import { create } from 'zustand'

import { isAutoConnection } from '@/store/blockchain'
import type { Network } from '@/types/settings/blockchain'

type ManualService = 'ark' | 'lightning' | 'nostr'

type ServiceAccessState = {
  connected: Partial<Record<ManualService, true>>
  connectService: (service: ManualService) => void
  disconnectAllServices: () => void
}

/**
 * Services the user connected by hand while in manual connection mode. Never
 * persisted; cleared when the app locks.
 */
const useServiceAccessStore = create<ServiceAccessState>()((set) => ({
  connectService: (service) =>
    set((state) => ({ connected: { ...state.connected, [service]: true } })),
  connected: {},
  disconnectAllServices: () => set({ connected: {} })
}))

/** Auto mode, or the user connected the service since the last unlock. */
function isServiceAllowed(service: ManualService, network?: Network) {
  return (
    isAutoConnection(network) ||
    useServiceAccessStore.getState().connected[service] === true
  )
}

export { isServiceAllowed, useServiceAccessStore }
export type { ManualService }
