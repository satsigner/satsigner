import {
  clearNetworkLog,
  connectNetworkLogStores
} from '@/api/networkLog/recorder'
import { useNetworkLogStore } from '@/store/networkLog'
import { useNetworkLogSettingsStore } from '@/store/networkLogSettings'

export function resetNetworkLog() {
  connectNetworkLogStores(useNetworkLogStore, useNetworkLogSettingsStore)
  clearNetworkLog()
  useNetworkLogSettingsStore.getState().setEnabled(true)
}

export const getNetworkLogEntries = () => useNetworkLogStore.getState().entries
