export type Bip38DecryptFailure = 'invalid' | 'wrongPassphrase'

export type Bip38DecryptResult =
  | {
      ok: true
      privateKeyHex: string
      compressed: boolean
    }
  | { ok: false; reason: Bip38DecryptFailure }
