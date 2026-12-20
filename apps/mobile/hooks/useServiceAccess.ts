import { useAutoConnection } from '@/hooks/useAutoConnection'
import { useServiceAccessStore } from '@/store/serviceAccess'
import type { ManualService } from '@/store/serviceAccess'
import type { Network } from '@/types/settings/blockchain'

/**
 * Whether a service may load data on its own: always in auto connection mode,
 * in manual mode only after the user connects it with `SSServiceConnectBar`.
 */
export function useServiceAccess(service: ManualService, network?: Network) {
  const isAuto = useAutoConnection(network)
  const isConnected = useServiceAccessStore(
    (state) => state.connected[service] === true
  )
  return isAuto || isConnected
}
