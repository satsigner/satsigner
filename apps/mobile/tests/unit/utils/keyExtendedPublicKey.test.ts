import { KeychainKind, Network } from 'react-native-bdk-sdk'

import type { DecryptedKey } from '@/types/models/Account'
import {
  getExtendedPublicKeyFromMnemonic,
  getExtendedPublicKeyFromMnemonicCustom,
  getPublicDescriptorFromMnemonic
} from '@/utils/bip39'
import { getKeyExtendedPublicKey } from '@/utils/key'

const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

// Same Electrum seed as in bip39.test.ts.
const ELECTRUM_SEGWIT_MNEMONIC =
  'love narrow noble little cat wonder daring drift absent lyrics noodle pudding'

function makeKey(
  secret: DecryptedKey['secret'],
  overrides: Partial<DecryptedKey> = {}
): DecryptedKey {
  return {
    creationType: 'importMnemonic',
    index: 0,
    iv: '',
    scriptVersion: 'P2WPKH',
    secret,
    ...overrides
  }
}

describe('getKeyExtendedPublicKey', () => {
  it('returns the stored extended public key', async () => {
    const key = makeKey({ extendedPublicKey: 'tpubStored', mnemonic: MNEMONIC })
    await expect(getKeyExtendedPublicKey(key, Network.Signet)).resolves.toBe(
      'tpubStored'
    )
  })

  it('derives the key from the mnemonic when only a private descriptor is stored', async () => {
    const key = makeKey({
      externalDescriptor: 'wpkh([73c5da0a/84h/1h/0h]tprv8ZgxMBicQKsP/0/*)',
      mnemonic: MNEMONIC
    })
    await expect(getKeyExtendedPublicKey(key, Network.Signet)).resolves.toBe(
      getExtendedPublicKeyFromMnemonic(MNEMONIC, '', Network.Signet, 'P2WPKH')
    )
  })

  it('derives from the stored path instead of the script default', async () => {
    const derivationPath = "m/84'/1'/1'"
    const key = makeKey({ mnemonic: MNEMONIC }, { derivationPath })
    const expected = getExtendedPublicKeyFromMnemonicCustom(
      MNEMONIC,
      '',
      Network.Signet,
      'P2WPKH',
      derivationPath
    )

    await expect(getKeyExtendedPublicKey(key, Network.Signet)).resolves.toBe(
      expected
    )
    expect(expected).not.toBe(
      getExtendedPublicKeyFromMnemonic(MNEMONIC, '', Network.Signet, 'P2WPKH')
    )
  })

  it('derives the key of an Electrum seed with the Electrum scheme', async () => {
    const descriptor = await getPublicDescriptorFromMnemonic(
      ELECTRUM_SEGWIT_MNEMONIC,
      'P2WPKH',
      KeychainKind.External,
      '',
      Network.Signet
    )
    const key = makeKey(
      {
        externalDescriptor: 'wpkh([e30a0cd1/0h]tprv8ZgxMBicQKsP/0/*)',
        mnemonic: ELECTRUM_SEGWIT_MNEMONIC
      },
      { derivationPath: "m/0'" }
    )

    const extendedPublicKey = await getKeyExtendedPublicKey(key, Network.Signet)

    expect(extendedPublicKey).toMatch(/^tpub/)
    expect(descriptor).toContain(extendedPublicKey)
  })

  it('reads the key from a public descriptor', async () => {
    const key = makeKey({
      externalDescriptor: 'wpkh([73c5da0a/84h/1h/0h]tpubDescriptorKey/0/*)'
    })
    await expect(getKeyExtendedPublicKey(key, Network.Signet)).resolves.toBe(
      'tpubDescriptorKey'
    )
  })

  it('returns an empty string without any public key material', async () => {
    const key = makeKey({ externalDescriptor: 'addr(tb1qexample)' })
    await expect(getKeyExtendedPublicKey(key, Network.Signet)).resolves.toBe('')
  })
})
