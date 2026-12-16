// BIP38 encrypted private keys:
// https://github.com/bitcoin/bips/blob/master/bip-0038.mediawiki
export type Bip38DecryptFailure = 'invalid' | 'wrongPassphrase'

type Bip38Failure = { ok: false; reason: Bip38DecryptFailure }

type Bip38DecryptedKey = {
  privateKeyHex: string
  compressed: boolean
}

export type Bip38UnlockedWif = Bip38DecryptedKey & { wif: string }

export type Bip38DecryptResult =
  | ({ ok: true } & Bip38DecryptedKey)
  | Bip38Failure

export type Bip38UnlockResult = ({ ok: true } & Bip38UnlockedWif) | Bip38Failure
