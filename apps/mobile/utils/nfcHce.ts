import { Platform } from 'react-native'

import {
  addHceEventListener,
  getHceCapabilities,
  isHceModuleAvailable,
  startHceEmulation,
  stopHceEmulation
} from '@/modules/ss-nfc-hce'
import type { NativeHceEvent } from '@/modules/ss-nfc-hce'
import type { NfcDeviceCapabilities } from '@/types/models/Nfc'

export type { NativeHceEvent }

async function getSafeAdapterStatus() {
  try {
    const { getNfcAdapterStatus } = await import('@/utils/nfcAdapterStatus')
    return await getNfcAdapterStatus()
  } catch {
    return { isEnabled: false, isSupported: false }
  }
}

export async function getNfcDeviceCapabilities(): Promise<NfcDeviceCapabilities> {
  const [adapterStatus, hceCaps] = await Promise.all([
    getSafeAdapterStatus(),
    Promise.resolve(getHceCapabilities())
  ])
  const isLinked = isHceModuleAvailable()

  return {
    androidApiLevel: hceCaps.androidApiLevel,
    deviceModel: hceCaps.deviceModel,
    hasHceFeature:
      Platform.OS === 'android' && isLinked && hceCaps.hasHceFeature,
    hasNfcHardware: adapterStatus.isSupported || hceCaps.hasNfcHardware,
    isHceModuleLinked: isLinked,
    isNfcEnabled: adapterStatus.isEnabled || hceCaps.isNfcEnabled,
    isSecureNfcEnabled: hceCaps.isSecureNfcEnabled,
    isSecureNfcSupported: hceCaps.isSecureNfcSupported,
    manufacturer: hceCaps.manufacturer,
    platform: Platform.OS
  }
}

export function canUseAndroidHce(): boolean {
  if (Platform.OS !== 'android') {
    return false
  }
  if (!isHceModuleAvailable()) {
    return false
  }
  return getHceCapabilities().hasHceFeature
}

export async function openDeviceNfcSettings(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false
  }
  try {
    const { default: NfcManager } = await import('react-native-nfc-manager')
    return await NfcManager.goToNfcSetting()
  } catch {
    return false
  }
}

export { addHceEventListener, startHceEmulation, stopHceEmulation }
