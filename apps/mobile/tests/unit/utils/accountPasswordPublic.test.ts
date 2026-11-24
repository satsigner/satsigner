import type { Key } from '@/types/models/Account'
import { publicFieldsResolver } from '@/utils/accountPasswordPublic'
import {
  getExtendedPublicKeyFromMnemonic,
  getFingerprintFromMnemonic
} from '@/utils/bip39'
import { appNetworkToBdkNetwork } from '@/utils/bitcoin'

const MNEMONIC =
  'visa toddler sentence rival twin believe report person library security stadium hurt'

const key: Key = {
  creationType: 'importMnemonic',
  index: 0,
  iv: '',
  scriptVersion: 'P2WPKH',
  secret: ''
}

describe('publicFieldsResolver', () => {
  it('keeps the xpub and public wallet descriptors of a singlesig seed', async () => {
    const resolve = publicFieldsResolver({
      network: 'testnet',
      policyType: 'singlesig'
    })
    const fingerprint = getFingerprintFromMnemonic(MNEMONIC)

    const { publicFields, walletDescriptors } = await resolve(key, {
      fingerprint,
      mnemonic: MNEMONIC
    })

    expect(publicFields.extendedPublicKey).toBe(
      getExtendedPublicKeyFromMnemonic(
        MNEMONIC,
        '',
        appNetworkToBdkNetwork('testnet'),
        'P2WPKH'
      )
    )
    expect(publicFields.fingerprint).toBe(fingerprint)
    expect(walletDescriptors?.[0]).toMatch(/^wpkh\(\[.+\]tpub.+\/0\/\*\)/)
    expect(walletDescriptors?.[1]).toMatch(/\/1\/\*\)/)
    expect(publicFields.externalDescriptor).toBe(walletDescriptors?.[0])
    expect(JSON.stringify({ publicFields, walletDescriptors })).not.toMatch(
      /tprv|visa toddler/
    )
  })

  it('keeps only the xpub of a multisig key', async () => {
    const resolve = publicFieldsResolver({
      network: 'testnet',
      policyType: 'multisig'
    })

    const { publicFields, walletDescriptors } = await resolve(
      { ...key, scriptVersion: 'P2WSH' },
      { mnemonic: MNEMONIC }
    )

    expect(publicFields.extendedPublicKey).toBeTruthy()
    expect(publicFields.externalDescriptor).toBeUndefined()
    expect(walletDescriptors).toBeUndefined()
  })
})
