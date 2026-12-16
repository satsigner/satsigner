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

const INT32_MAX = 0x7f_ff_ff_ff
const UINT32_RANGE = 0x1_00_00_00_00

// Kotlin takes a signed Int, so an unsigned hash above INT32_MAX would be
// clamped on the way across the bridge. Send the same 32 bits as signed.
function toSignedInt32(unsignedValue: number): number {
  return unsignedValue > INT32_MAX
    ? unsignedValue - UINT32_RANGE
    : unsignedValue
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
  return native.startEmulation(
    payloadBase64,
    ndefBase64,
    toSignedInt32(transferIdHash)
  )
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
