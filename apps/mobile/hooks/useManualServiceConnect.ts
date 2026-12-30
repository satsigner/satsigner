import { useArkStore } from '@/store/ark'
import { isAutoConnection, useBlockchainStore } from '@/store/blockchain'
import { useLightningStore } from '@/store/lightning'
import { useServiceAccessStore } from '@/store/serviceAccess'
import { getManualServiceForPath } from '@/utils/manualService'

/** Connects the service of a screen, when it waits for the user to do so. */
export function useManualServiceConnect(path: string) {
  const service = getManualServiceForPath(path)
  const isConnected = useServiceAccessStore((state) =>
    service ? state.connected[service] === true : false
  )
  const connectService = useServiceAccessStore((state) => state.connectService)
  const blockchain = useBlockchainStore()
  const arkAccounts = useArkStore((state) => state.accounts)
  const hasLightningNode = useLightningStore((state) => state.config !== null)

  // Ark accounts keep their own network, whichever one is selected.
  const waitsByService = {
    ark: arkAccounts.some(
      ({ network }) => !isAutoConnection(network, blockchain)
    ),
    lightning: hasLightningNode && !isAutoConnection(undefined, blockchain),
    nostr: !isAutoConnection(undefined, blockchain)
  }

  function connect() {
    if (service) {
      connectService(service)
    }
  }

  return {
    connect,
    isWaiting: service !== undefined && !isConnected && waitsByService[service]
  }
}
