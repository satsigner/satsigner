import { captureNetworkRequests } from '@/api/networkLog/capture'
import {
  connectNetworkLogStores,
  loadNetworkLog
} from '@/api/networkLog/recorder'
import { useNetworkLogStore } from '@/store/networkLog'
import { useNetworkLogSettingsStore } from '@/store/networkLogSettings'

connectNetworkLogStores(useNetworkLogStore, useNetworkLogSettingsStore)
loadNetworkLog()
captureNetworkRequests()
