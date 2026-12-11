import type { ScriptVersionType } from '@/types/models/Script'

export type WifDecodeFailure = 'invalid' | 'network'

export type WifDecodeResult =
  | { ok: true; privateKeyHex: string; compressed: boolean }
  | { ok: false; reason: WifDecodeFailure }

export type WifDetectResult =
  | { ok: true; privateKeyHex: string; compressed: boolean; isMainnet: boolean }
  | { ok: false }

export type WifScriptLimitReason = 'uncompressed' | 'unsupported'

export type WifScriptLimit = {
  script: ScriptVersionType
  reason: WifScriptLimitReason
}
