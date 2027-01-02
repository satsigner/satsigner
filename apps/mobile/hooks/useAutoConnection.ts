import { isAutoConnection, useBlockchainStore } from '@/store/blockchain'
import type { Network } from '@/types/settings/blockchain'

/**
 * Whether data may be requested without the user asking for it. Gate every
 * query, poll and effect that runs on its own with it; in manual mode offer
 * `SSManualFetchButton` instead. Defaults to the selected network.
 */
export function useAutoConnection(network?: Network) {
  return useBlockchainStore((state) => isAutoConnection(network, state))
}
