export type NfcPayloadKind =
  | 'text'
  | 'address'
  | 'invoice'
  | 'cashu'
  | 'psbt'
  | 'labels'
  | 'backup'
  | 'binary'

export type NfcChunkMode = 'auto' | 'short' | 'extended1k' | 'extended4k'

export type NfcEmitMode = 'auto' | 'hce' | 'tag'

export type NfcWriteTarget = Exclude<NfcEmitMode, 'auto'>

export type NfcModalMode = 'read' | 'write'

export type NfcTransferProtocol = 'satsigner-hce' | 'ndef-t4t' | 'ndef-tag'

export type NfcTransferProgress = {
  bytesTransferred: number
  chunkIndex: number
  chunkSize: number
  elapsedMs: number
  protocol: NfcTransferProtocol
  totalBytes: number
}

export type NfcTransferStats = {
  chunkCount: number
  chunkSize: number
  compressed: boolean
  elapsedMs: number
  integrityVerified: boolean
  kind: NfcPayloadKind
  maxTransceiveLength: number | null
  protocol: NfcTransferProtocol
  rawByteLength: number
  sha256Hex: string | null
  throughputBytesPerSec: number
  wireByteLength: number
}

export type NFCReadResult = {
  textRecordSignedTxHex?: string
  txnRecordPayload?: Uint8Array
  text?: string
  rawBytes?: Uint8Array
  stats?: NfcTransferStats
}

export type NfcDeviceCapabilities = {
  androidApiLevel: number
  deviceModel: string
  hasHceFeature: boolean
  hasNfcHardware: boolean
  isHceModuleLinked: boolean
  isNfcEnabled: boolean
  isSecureNfcEnabled: boolean
  isSecureNfcSupported: boolean
  manufacturer: string
  platform: string
}

export type NfcTestPresetId =
  | 'address'
  | 'bip21'
  | 'bolt11'
  | 'cashuSmall'
  | 'cashuLarge'
  | 'psbtSmall'
  | 'psbtLarge'
  | 'labels500'
  | 'backupMedium'
  | 'backupLarge'
  | 'stress1mb'

export type NfcTestPreset = {
  description: string
  id: NfcTestPresetId
  kind: NfcPayloadKind
  label: string
  payload: string
  rawByteLength: number
  sha256Hex: string
}
