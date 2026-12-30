import { t } from '@/locales'
import {
  getInvalidDescriptorError,
  validateAddress,
  validateCombinedDescriptor,
  validateDerivationPath,
  validateDescriptor,
  validateDescriptorFormat,
  validateDescriptorNetwork,
  validateExtendedKey,
  validateFingerprint
} from '@/utils/validation'

import {
  COSIGNER_KEY_DESCRIPTOR,
  COSIGNERS,
  MAINNET_COSIGNER_KEY_DESCRIPTOR,
  P2SH_MULTISIG_DESCRIPTOR,
  P2SH_P2WSH_MULTISIG_DESCRIPTOR,
  P2WSH_MULTISIG_APOSTROPHE_DESCRIPTOR,
  P2WSH_MULTISIG_DESCRIPTOR
} from './multisigDescriptorSamples'

describe('validates addresses', () => {
  const validAddresses = [
    // BITCOIN MAINNET ADDRESSES
    '1HQQLXjYGesJunxE5fwFxHbG9Ks53nyZr9', // P2PKH (Pay to Public Key Hash):
    '3J6RG5DypZBgzxefCmbrNuxCHr9nfPmcbF', // P2SH (Pay to Script Hash):
    'bc1qmj3dcj45tugree3f87mrxvc5aqm4hkz4vhskgj', // P2WPKH (Pay to Witness Public Key Hash):
    'bc1pptev7vzxjvlpnazg6zk4l9j3qw6990kwfmz43ppyms79525qzf8q604wxw', // P2TR (Pay to Taproot):
    // BITCOIN TESTNET ADDRESSES
    'mwvMdapX5gJZguRqoEudnCob1KTmxSxP9p', // P2PKH:
    '2N9edKpA1S1h3CkHCsuDizrwTWCMxPsB1Qr', // P2SH:
    'tb1qmj3dcj45tugree3f87mrxvc5aqm4hkz4x3t9np', // P2WPKH:
    'tb1pptev7vzxjvlpnazg6zk4l9j3qw6990kwfmz43ppyms79525qzf8qd8rpup', // P2TR:
    'n3GNqMveyvaPvUbH469vDRadqpJMPc84JA', // P2PKH (n prefix):
    // BITCOIN REGTEST ADDRESSES
    'bcrt1q6rhpng9evdsfnn833a4f4vej0asu6dk5srld6x', // P2WPKH:
    // UPPERCASE BECH32 (QR alphanumeric mode)
    'BC1Q8D968EG8UA3DK8MKQL9D0VJ35NZPLSD4ZMULUS'
  ]

  const invalidAddresses = [
    'bc1p11111111111111111111111111111111111111',
    'bc5p5cyxnuxmeuwuvkwfem96l8z2f8g8g8g8g8g8g8',
    'myqtdq5wcy9vcm6z2muxla0y0eg94h06jgkcqnhhy4f',
    // Address shape with a broken checksum
    '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb',
    ''
  ]

  it('recognizes valid addresses', () => {
    for (const address of validAddresses) {
      expect(validateAddress(address)).toBe(true)
    }
  })

  it('recognizes invalid addresses', () => {
    for (const address of invalidAddresses) {
      expect(validateAddress(address)).toBe(false)
    }
  })
})

describe('validates derivation paths', () => {
  const validDerivationPaths = [
    "m/44'/0'/0'/0",
    "m/84'/0'/0'/0",
    "m/86'/0'/0'/0",
    'm/44h/0h/0h/0',
    'm/84h/0h/0h/0',
    'm/86h/0h/0h/0',
    'm/1/2/3/4/5/6/7/8/9',
    "m/1'/2'/3'/4'/5'/6'/7'/8'/9'",
    'm/1/256',
    'm/1',
    "M/44'/0'/0'/0",
    "M/84'/0'/0'/0",
    "M/86'/0'/0'/0",
    'M/44h/0h/0h/0',
    'M/84h/0h/0h/0',
    'M/86h/0h/0h/0',
    'M/1/2/3/4/5/6/7/8/9',
    "M/1'/2'/3'/4'/5'/6'/7'/8'/9'",
    'M/1/256',
    'M/1',
    '1/2'
  ]
  const invalidDerivationPaths = ["m/44'/0'/0'/0/", 'm/44h/0h/0h/0/', 'm/a/b/c']

  it('recognizes valid derivation paths', () => {
    for (const path of validDerivationPaths) {
      expect(validateDerivationPath(path)).toBe(true)
    }
  })

  it('recognizes invalid derivation paths', () => {
    for (const path of invalidDerivationPaths) {
      expect(validateDerivationPath(path)).toBe(false)
    }
  })
})

describe('validates master fingerprints', () => {
  const validFingerprints = [
    'a0b1c2d3',
    '0dfe45ff',
    '12345678',
    'abcdefde',
    'b1e3d434'
  ]
  const invalidFingerprints = [
    'abcdefga',
    'imnopqab',
    '12g56789',
    '0123uu',
    'aaa',
    '1234'
  ]

  it('recognizes valid fingerprints', () => {
    for (const fingerprint of validFingerprints) {
      expect(validateFingerprint(fingerprint)).toBe(true)
    }
  })

  it('recognizes invalid fingerprints', () => {
    for (const fingerprint of invalidFingerprints) {
      expect(validateFingerprint(fingerprint)).toBe(false)
    }
  })
})

describe('validates extended keys', () => {
  const validExtendedKeys = [
    'xprvA3aefawL5RncTfcTBQCcD54pyyjJEe9FnNDHUh4tKFEQ7oZbxcKRETqLTJ4axsBwYzBBmqBYZYhM2a1pyZZKme265kU87bSezSS9kjN3huL',
    'xpub69M34K123tT7uiHGKBGrMe4KNnKuedu3hQFDhzovR938S3V5E5x7bv58sfej8rQ7hZLtXbTdDkjLpn5crdRKm3uphmEY24q28rMYT7qyXEr',
    'yprvALKcEo52JyxDRqdCgNnZ2x2P2UYcGPCpFWSGoatm9w7K8eeFFXjhVbnFGhxwchqiFC7qrMzz65MtHTFZb8pk5VRHVzBgfaqQh9UdkmSCh2v',
    'ypub6V5HorTR9bEwjVHAuAsjuhZapV766WDUPjz2KX93c74wSQde7Y9HMEqZJpjKA67rF7bkuZshe8ovTCcy27KMuyBkC3kpPt38HHVdGxV5Rbg',
    'zprvAWgYBBk7JR8GkkTuJFcj1jDuRv4WNw9cJruyifb4B2A6WSrbo114tiRTasQz1BoE3fBiB9PCNu82BPe1LeRCwFxE4wNj6ZSMMDkZLzxrLEX',
    'zpub6meLgZBh2ond7rC77f8jHxKUgd8bChCimrCQgEpiEC2NGzWZTbTsdq2cszuAJ1KwUgv8no6cweqrGHWDQ1Mi92H3tq1f7nhFJiBSkRFPNKR'
  ]

  it('recognizes valid extended keys', () => {
    for (const key of validExtendedKeys) {
      expect(validateExtendedKey(key)).toBe(true)
    }
  })
})

const TESTNET_COMBINED_DESCRIPTOR =
  "wpkh([60c6c741/84'/1'/0']tpubDDSsu3cncmRPe7hd3TYa419HMeHkdhGKNmUA17dDfyUogBE5pRKDPV14reDahCasFuJK9Zrnb9NXchBXCjhzgxRJgd5XHrVumiiqaTSwedx/<0;1>/*)#3qsy06cj"

describe('validates combined descriptors', () => {
  const combinedDescriptor = TESTNET_COMBINED_DESCRIPTOR

  function translateError(error: string | undefined) {
    return t(`account.import.error.${error}`)
  }

  it('returns a translated error for an invalid descriptor', () => {
    const { error, isValid } = validateCombinedDescriptor('not a descriptor')

    expect(isValid).toBe(false)
    expect(error).toBe('descriptorFormat')
    expect(translateError(error)).not.toMatch(/missing/i)
  })

  it('returns a translated error for a script version mismatch', () => {
    const { error, isValid } = validateCombinedDescriptor(
      combinedDescriptor,
      'P2TR'
    )

    expect(isValid).toBe(false)
    expect(error).toBe('descriptorIncompatible')
    expect(translateError(error)).not.toMatch(/missing/i)
  })
})

describe('validates combined descriptors of any derivation path length', () => {
  const tpub =
    'tpubDDxv9NWcumyxu5KYn42hcPqihQDwTH4w6ejfQhptkV1CwGSX6kjVi9XQGuceuDkXdMvrAPv5JNLdFp7qQEcxtm1Htis1x22bAmMUUKimMug'

  it.each([
    `wsh(pk([bd2ea5de/48'/1'/0'/2']${tpub}/<0;1>/*))`,
    `wpkh([bd2ea5de/84'/1'/0']${tpub}/<0;1>/*)`,
    `wpkh([bd2ea5de/84h/1h/0h]${tpub}/<0,1>/*)`,
    `pkh([bd2ea5de/0']${tpub}/<0;1>/*)`,
    `wpkh([84'/1'/0']${tpub}/<0;1>/*)`,
    `wpkh(${tpub}/<0;1>/*)`
  ])('accepts %s', (descriptor) => {
    expect(validateDescriptor(descriptor)).toBe(true)
  })

  it.each([
    `wpkh([bd2ea5de/84'/1'/0']${tpub}/<0;2>/*)`,
    `wpkh([bd2ea5de/84'/1'/0']${tpub}<0;1>/*)`
  ])('rejects %s', (descriptor) => {
    expect(validateDescriptor(descriptor)).toBe(false)
  })
})

describe('validates multisig descriptors in every script wrapper', () => {
  const descriptors = {
    'sh(sortedmulti)': P2SH_MULTISIG_DESCRIPTOR,
    'sh(wsh(sortedmulti))': P2SH_P2WSH_MULTISIG_DESCRIPTOR,
    'wsh(sortedmulti)': P2WSH_MULTISIG_DESCRIPTOR
  }

  it.each(Object.entries(descriptors))('accepts %s', (_wrapper, descriptor) => {
    expect(validateDescriptor(descriptor)).toBe(true)
    expect(validateDescriptorFormat(descriptor)).toBe(true)
  })

  it('accepts the same nested descriptor on every call', () => {
    expect(validateDescriptor(P2SH_P2WSH_MULTISIG_DESCRIPTOR)).toBe(true)
    expect(validateDescriptor(P2SH_P2WSH_MULTISIG_DESCRIPTOR)).toBe(true)
  })
})

describe('rejects descriptors whose checksum does not match', () => {
  const [multisigBody] = P2WSH_MULTISIG_DESCRIPTOR.split('#')

  it('accepts a descriptor with its own checksum or none', () => {
    expect(validateDescriptor(COSIGNER_KEY_DESCRIPTOR)).toBe(true)
    expect(validateDescriptor(P2WSH_MULTISIG_APOSTROPHE_DESCRIPTOR)).toBe(true)
    expect(validateDescriptor(multisigBody)).toBe(true)
  })

  it('rejects a changed threshold that keeps the old checksum', () => {
    const oneOfThree = P2WSH_MULTISIG_DESCRIPTOR.replace(
      'sortedmulti(2,',
      'sortedmulti(1,'
    )

    expect(validateDescriptor(oneOfThree)).toBe(false)
    expect(getInvalidDescriptorError(oneOfThree)).toBe('checksumInvalid')
  })

  it('rejects a mistyped checksum', () => {
    const mistyped = COSIGNER_KEY_DESCRIPTOR.replace(/#\w+$/, '#vd4fy20q')

    expect(validateDescriptor(mistyped)).toBe(false)
    expect(getInvalidDescriptorError(mistyped)).toBe('checksumInvalid')
  })

  it('reports a malformed descriptor as a format error', () => {
    expect(getInvalidDescriptorError('not a descriptor')).toBe(
      'descriptorFormat'
    )
  })

  it('reports a checksum mismatch on a combined descriptor', () => {
    const tampered = P2WSH_MULTISIG_DESCRIPTOR.replace(
      'sortedmulti(2,',
      'sortedmulti(1,'
    )
    const { error, isValid } = validateCombinedDescriptor(tampered, 'P2WSH')

    expect(isValid).toBe(false)
    expect(error).toBe('checksumInvalid')
    expect(t(`account.import.error.${error}`)).not.toMatch(/missing/i)
  })
})

describe('validates the network of descriptor keys', () => {
  it('accepts testnet keys on signet and testnet only', () => {
    expect(validateDescriptorNetwork(COSIGNER_KEY_DESCRIPTOR, 'signet')).toBe(
      true
    )
    expect(validateDescriptorNetwork(COSIGNER_KEY_DESCRIPTOR, 'testnet')).toBe(
      true
    )
    expect(validateDescriptorNetwork(COSIGNER_KEY_DESCRIPTOR, 'bitcoin')).toBe(
      false
    )
  })

  it('accepts mainnet keys on mainnet only', () => {
    expect(
      validateDescriptorNetwork(MAINNET_COSIGNER_KEY_DESCRIPTOR, 'bitcoin')
    ).toBe(true)
    expect(
      validateDescriptorNetwork(MAINNET_COSIGNER_KEY_DESCRIPTOR, 'signet')
    ).toBe(false)
  })

  it('checks every key of a multisig descriptor', () => {
    const mixed = P2WSH_MULTISIG_DESCRIPTOR.replace(
      COSIGNERS[1].p2wsh,
      'xpub6DkFAXWQ2dHxq2vatrt9qyA3bXYU4ToWQwCHbf5XB2mSTexcHZCeKS1VZYcPoBd5X8yVcbXFHJR9R8UCVpt82VX1VhR28mCyxUFL4r6KFrf'
    )

    expect(validateDescriptorNetwork(P2WSH_MULTISIG_DESCRIPTOR, 'signet')).toBe(
      true
    )
    expect(validateDescriptorNetwork(mixed, 'signet')).toBe(false)
  })

  it('reports a combined descriptor for another network', () => {
    const { error, isValid } = validateCombinedDescriptor(
      TESTNET_COMBINED_DESCRIPTOR,
      'P2WPKH',
      'bitcoin'
    )

    expect(isValid).toBe(false)
    expect(error).toBe('networkIncompatible')
    expect(t(`account.import.error.${error}`)).not.toMatch(/missing/i)
  })

  it('accepts a combined descriptor for the selected network', () => {
    const { isValid } = validateCombinedDescriptor(
      TESTNET_COMBINED_DESCRIPTOR,
      'P2WPKH',
      'signet'
    )

    expect(isValid).toBe(true)
  })
})
