import { requireOptionalNativeModule } from 'expo-modules-core'
import { Platform } from 'react-native'

export type NativeHceCapabilities = {
  androidApiLevel: number
  deviceModel: string
  hasHceFeature: boolean
  hasNfcHardware: boolean
  isNfcEnabled: boolean
  isSecureNfcEnabled: boolean
  isSecureNfcSupported: boolean
  manufacturer: string
}

export type NativeHceEvent =
  | {
      type: 'reader_selected'
      protocol: 'satsigner' | 'ndef'
      totalBytes: number
    }
  | {
      type: 'chunk_sent'
      protocol: 'satsigner'
      bytesTransferred: number
      totalBytes: number
      chunkSize: number
      chunkIndex: number
    }
  | {
      type: 'transfer_complete'
      protocol: 'satsigner' | 'ndef'
      bytesTransferred: number
      totalBytes: number
    }
  | {
      type: 'deactivated'
      reason: 'link_loss' | 'deselected' | 'unknown'
    }

type SsNfcHceNative = {
  addListener(
    eventName: 'onHceEvent',
    listener: (event: NativeHceEvent) => void
  ): { remove(): void }
  getCapabilities(): NativeHceCapabilities
  startEmulation(
    payloadBase64: string,
    ndefBase64: string | null,
    transferIdHash: number
  ): Promise<boolean>
  stopEmulation(): Promise<boolean>
}

const FALLBACK_CAPABILITIES: NativeHceCapabilities = {
  androidApiLevel: 0,
  deviceModel: Platform.OS,
  hasHceFeature: false,
  hasNfcHardware: false,
  isNfcEnabled: false,
  isSecureNfcEnabled: false,
  isSecureNfcSupported: false,
  manufacturer: Platform.OS
}

function getNativeModule(): SsNfcHceNative | null {
  if (Platform.OS !== 'android') {
    return null
  }
  return requireOptionalNativeModule<SsNfcHceNative>('SsNfcHce')
}

export function isHceModuleAvailable(): boolean {
  return getNativeModule() !== null
}

export function getHceCapabilities(): NativeHceCapabilities {
  const native = getNativeModule()
  if (!native) {
    return FALLBACK_CAPABILITIES
  }
  return native.getCapabilities()
}

export function startHceEmulation(
  payloadBase64: string,
  ndefBase64: string | null,
  transferIdHash: number
): Promise<boolean> {
  const native = getNativeModule()
  if (!native) {
    return Promise.reject(
      new Error('Android HCE module is not available on this device')
    )
  }
  // Kotlin takes a signed Int; send the same 32 bits so hashes above
  // 0x7fffffff are not clamped on the way across the bridge.
  return native.startEmulation(payloadBase64, ndefBase64, transferIdHash | 0)
}

export function stopHceEmulation(): Promise<boolean> {
  const native = getNativeModule()
  if (!native) {
    return Promise.resolve(false)
  }
  return native.stopEmulation()
}

export function addHceEventListener(
  listener: (event: NativeHceEvent) => void
): { remove(): void } {
  const native = getNativeModule()
  if (!native) {
    return { remove: () => undefined }
  }
  return native.addListener('onHceEvent', listener)
}
