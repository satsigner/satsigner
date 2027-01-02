export type SecretReveal =
  | { status: 'locked' }
  | { status: 'dismissed' }
  | { status: 'empty' }
  | { status: 'mnemonic'; mnemonic: string }
  | { status: 'wif'; wif: string }
