import { useLocalSearchParams } from 'expo-router'

import { useBlockchainStore } from '@/store/blockchain'
import { useSettingsStore } from '@/store/settings'
import { NetworkSchema } from '@/types/settings/blockchain'

/**
 * The network an Explorer screen shows: the one its link was opened for, or
 * else the Explorer toggle. The wallet's selected network plays no part.
 */
export function useExplorerNetwork() {
  const { network } = useLocalSearchParams<{ network?: string }>()
  const preferredNetwork = useSettingsStore((state) => state.explorerNetwork)
  const linkedNetwork = NetworkSchema.safeParse(network)
  return linkedNetwork.success ? linkedNetwork.data : preferredNetwork
}

export function useExplorerServer() {
  const network = useExplorerNetwork()
  const server = useBlockchainStore((state) => state.configs[network].server)
  return { network, server }
}
