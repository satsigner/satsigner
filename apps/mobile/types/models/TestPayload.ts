export type TestPayloadPreset<TId extends string, TKind extends string> = {
  description: string
  id: TId
  kind: TKind
  label: string
  payload: string
  rawByteLength: number
  sha256Hex: string
}
