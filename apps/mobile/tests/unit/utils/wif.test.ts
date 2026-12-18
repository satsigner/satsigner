import bs58check from 'bs58check'

import { t } from '@/locales'
import type { DetectedContent } from '@/utils/contentDetector'
import { descriptorHasPrivateKeyMaterial } from '@/utils/descriptor'
import { InvalidInputError } from '@/utils/errors'
import {
  decodeWif,
  detectWif,
  encodeWif,
  isScriptVersionAllowedForWif,
  privateKeyFromScan,
  publicDescriptorFromPrivateKey,
  requireWifImportSecret,
  unlockBip38Wif,
  walletDescriptorsFromPrivateKey,
  wifImportSecret,
  wifInputError,
  wifScriptLimits
} from '@/utils/wif'

// The example key of the Bitcoin Wiki WIF page
// (https://en.bitcoin.it/wiki/Wallet_import_format), with its uncompressed WIF
// from that page and the compressed WIF of the same key.
const PRIVATE_KEY_HEX =
  '0c28fca386c7a227600b2fe50b7cae11ec86d3bf1fbe471be89827e19d72aa1d'
const COMPRESSED_WIF = 'KwdMAjGmerYanjeui5SHS7JkmpZvVipYvB2LJGU1ZxJwYvP98617'
const UNCOMPRESSED_WIF = '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ'
const ZERO_KEY_HEX = '00'.repeat(32)
const CURVE_ORDER_HEX =
  'fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141'

describe('wifInputError', () => {
  it('shows nothing for an empty field, a valid WIF or a BIP38 key', () => {
    expect(
      wifInputError('  ', decodeWif('  ', 'bitcoin'), false)
    ).toBeUndefined()
    expect(
      wifInputError(COMPRESSED_WIF, decodeWif(COMPRESSED_WIF, 'bitcoin'), false)
    ).toBeUndefined()
    expect(
      wifInputError('6Pencrypted', decodeWif('6Pencrypted', 'bitcoin'), true)
    ).toBeUndefined()
  })

  it('tells a WIF of another network from an invalid one', () => {
    expect(
      wifInputError(COMPRESSED_WIF, decodeWif(COMPRESSED_WIF, 'signet'), false)
    ).toBe(t('account.import.wif.networkMismatch'))
    expect(wifInputError('nope', decodeWif('nope', 'bitcoin'), false)).toBe(
      t('account.import.wif.invalid')
    )
  })
})

function scanned(type: DetectedContent['type']): DetectedContent {
  return { cleaned: 'key', isValid: true, raw: ' key ', type }
}

describe('privateKeyFromScan', () => {
  it.each(['bitcoin_wif', 'bitcoin_bip38'] as const)(
    'returns the cleaned text of a %s scan',
    (type) => {
      expect(privateKeyFromScan(scanned(type))).toBe('key')
    }
  )

  it('rejects a scan that is not a private key', () => {
    const read = () => privateKeyFromScan(scanned('bitcoin_address'))
    expect(read).toThrow(InvalidInputError)
    expect(read).toThrow(t('account.import.wif.invalid'))
  })
})

describe('unlockBip38Wif', () => {
  const ENCRYPTED_COMPRESSED =
    '6PYNKZ1EAgYgmQfmNVamxyXVWHzK5s6DGhwP4J5o44cvXdoY7sRzhtpUeo'
  const PASSPHRASE = 'TestingOneTwoThree'

  it.each(['bitcoin', 'signet'] as const)(
    'returns a WIF for the %s network',
    async (network) => {
      const result = await unlockBip38Wif(
        ENCRYPTED_COMPRESSED,
        PASSPHRASE,
        network
      )
      if (!result.ok) {
        throw new Error(`unlock failed: ${result.reason}`)
      }
      expect(decodeWif(result.wif, network)).toStrictEqual({
        compressed: true,
        ok: true,
        privateKeyHex: result.privateKeyHex
      })
    }
  )

  it('reports a wrong passphrase', async () => {
    await expect(
      unlockBip38Wif(ENCRYPTED_COMPRESSED, 'wrong', 'bitcoin')
    ).resolves.toStrictEqual({ ok: false, reason: 'wrongPassphrase' })
  })
})

describe('detectWif', () => {
  it('turns away text longer than a WIF without decoding it', () => {
    const decode = jest.spyOn(bs58check, 'decode')

    expect(detectWif(`cHNidP8B${'z'.repeat(40_000)}`)).toStrictEqual({
      ok: false
    })
    expect(decode).not.toHaveBeenCalled()
    decode.mockRestore()
  })
})

describe('decodeWif', () => {
  it('keeps the 32-byte key and drops the WIF string', () => {
    const decoded = decodeWif(COMPRESSED_WIF, 'bitcoin')
    expect(decoded).toStrictEqual({
      compressed: true,
      ok: true,
      privateKeyHex: PRIVATE_KEY_HEX
    })
    if (!decoded.ok) {
      return
    }
    expect(JSON.stringify(decoded)).not.toContain(COMPRESSED_WIF)
  })

  it('rejects a checksum that does not match', () => {
    const broken = `${COMPRESSED_WIF.slice(0, -1)}X`
    expect(decodeWif(broken, 'bitcoin')).toStrictEqual({
      ok: false,
      reason: 'invalid'
    })
  })

  it('refuses a network byte that does not match the account', () => {
    expect(decodeWif(COMPRESSED_WIF, 'testnet')).toStrictEqual({
      ok: false,
      reason: 'network'
    })
    expect(decodeWif(COMPRESSED_WIF, 'signet')).toStrictEqual({
      ok: false,
      reason: 'network'
    })
  })

  it('rejects a key outside the curve order without throwing', () => {
    for (const keyHex of [ZERO_KEY_HEX, CURVE_ORDER_HEX]) {
      expect(encodeWif(keyHex, 'bitcoin', true)).toBeUndefined()
      const payload = Buffer.concat([
        Buffer.from([0x80]),
        Buffer.from(keyHex, 'hex'),
        Buffer.from([0x01])
      ])
      const wif = bs58check.encode(payload)
      expect(decodeWif(wif, 'bitcoin')).toStrictEqual({
        ok: false,
        reason: 'invalid'
      })
    }
  })

  it('accepts the testnet version byte on testnet and signet', () => {
    const decoded = decodeWif(
      'cNfTcM9zUuCLjePzfHFokPzhvnbdwbsUgfGRS9QS1Yf7pUCgcyRD',
      'signet'
    )
    expect(decoded.ok).toBe(true)
  })
})

describe('wif script limits', () => {
  it('allows only legacy pkh for an uncompressed key', () => {
    expect(isScriptVersionAllowedForWif('P2PKH', false)).toBe(true)
    expect(isScriptVersionAllowedForWif('P2WPKH', false)).toBe(false)
    expect(isScriptVersionAllowedForWif('P2TR', false)).toBe(false)
    expect(isScriptVersionAllowedForWif('P2SH-P2WPKH', false)).toBe(false)
    expect(wifScriptLimits(false).map((limit) => limit.script)).toStrictEqual([
      'P2SH-P2WPKH',
      'P2WPKH',
      'P2TR'
    ])
    expect(
      wifScriptLimits(false).every((limit) => limit.reason === 'uncompressed')
    ).toBe(true)
  })

  it('allows pkh, wpkh, and tr for a compressed key', () => {
    expect(isScriptVersionAllowedForWif('P2PKH', true)).toBe(true)
    expect(isScriptVersionAllowedForWif('P2WPKH', true)).toBe(true)
    expect(isScriptVersionAllowedForWif('P2TR', true)).toBe(true)
    expect(wifScriptLimits(true)).toStrictEqual([
      { reason: 'unsupported', script: 'P2SH-P2WPKH' }
    ])
  })
})

describe('requireWifImportSecret', () => {
  it('returns the secret of a key that fits the script', () => {
    expect(
      requireWifImportSecret(decodeWif(COMPRESSED_WIF, 'bitcoin'), 'P2WPKH')
    ).toMatchObject({ privateKey: PRIVATE_KEY_HEX, privateKeyCompressed: true })
  })

  it.each([
    [
      'a key of another network',
      COMPRESSED_WIF,
      'signet',
      'account.import.wif.networkMismatch'
    ],
    ['an invalid key', 'nope', 'bitcoin', 'account.import.wif.invalid'],
    [
      'an uncompressed key on a segwit script',
      UNCOMPRESSED_WIF,
      'bitcoin',
      'account.import.wif.invalid'
    ]
  ] as const)('refuses %s', (_description, wif, network, messageKey) => {
    const requireSecret = () =>
      requireWifImportSecret(decodeWif(wif, network), 'P2WPKH')
    expect(requireSecret).toThrow(InvalidInputError)
    expect(requireSecret).toThrow(t(messageKey))
  })
})

describe('wifImportSecret', () => {
  it('stores a public descriptor with no private key and no derivation', () => {
    const decoded = decodeWif(UNCOMPRESSED_WIF, 'bitcoin')
    if (!decoded.ok) {
      throw new Error('expected a valid WIF')
    }
    const secret = wifImportSecret(decoded, 'P2PKH')
    expect(secret?.externalDescriptor?.includes('/*')).toBe(false)
    expect(secret?.externalDescriptor?.startsWith('pkh(04')).toBe(true)
    expect(secret?.privateKey).toBe(PRIVATE_KEY_HEX)
    expect(secret?.privateKeyCompressed).toBe(false)
    expect(JSON.stringify(secret)).not.toContain(UNCOMPRESSED_WIF)
    expect(
      descriptorHasPrivateKeyMaterial(secret?.externalDescriptor ?? '')
    ).toBe(false)
    expect(secret?.externalDescriptor?.includes(PRIVATE_KEY_HEX)).toBe(false)
  })

  it('builds wpkh and 64-hex x-only tr descriptors from the compressed public key', () => {
    const wpkh = publicDescriptorFromPrivateKey(PRIVATE_KEY_HEX, true, 'P2WPKH')
    const tr = publicDescriptorFromPrivateKey(PRIVATE_KEY_HEX, true, 'P2TR')
    expect(wpkh?.startsWith('wpkh(02')).toBe(true)
    const wpkhKey = wpkh?.match(/^wpkh\(([0-9a-f]+)\)#/)?.[1]
    const trKey = tr?.match(/^tr\(([0-9a-f]+)\)#/)?.[1]
    expect(wpkhKey).toHaveLength(66)
    expect(trKey).toHaveLength(64)
    expect(trKey).toBe(wpkhKey?.slice(2))
    expect(tr?.includes('/*')).toBe(false)
    expect(
      publicDescriptorFromPrivateKey(PRIVATE_KEY_HEX, false, 'P2WPKH')
    ).toBeUndefined()
  })

  it('returns undefined without throwing for non-hex or out-of-range keys', () => {
    const nonHex64 = `zzzz${'01'.repeat(30)}`
    expect(
      publicDescriptorFromPrivateKey(nonHex64, true, 'P2WPKH')
    ).toBeUndefined()
    expect(encodeWif(nonHex64, 'bitcoin', true)).toBeUndefined()
    expect(
      encodeWif(`${PRIVATE_KEY_HEX}garbage`, 'bitcoin', true)
    ).toBeUndefined()
  })
})

describe('walletDescriptorsFromPrivateKey', () => {
  it('gives BDK a private receive descriptor and a different change descriptor', () => {
    const descriptors = walletDescriptorsFromPrivateKey(
      PRIVATE_KEY_HEX,
      true,
      'P2WPKH',
      'bitcoin'
    )
    expect(descriptors?.receive.startsWith(`wpkh(${COMPRESSED_WIF})`)).toBe(
      true
    )
    expect(descriptors?.change.startsWith(`pkh(${COMPRESSED_WIF})`)).toBe(true)
    expect(descriptors?.receive).not.toBe(descriptors?.change)
    expect(descriptorHasPrivateKeyMaterial(descriptors?.receive ?? '')).toBe(
      true
    )
  })

  it('uses a wrapped pkh change descriptor for an uncompressed key', () => {
    const descriptors = walletDescriptorsFromPrivateKey(
      PRIVATE_KEY_HEX,
      false,
      'P2PKH',
      'bitcoin'
    )
    expect(descriptors?.receive.startsWith(`pkh(${UNCOMPRESSED_WIF})`)).toBe(
      true
    )
    expect(descriptors?.change.startsWith(`sh(pkh(${UNCOMPRESSED_WIF}))`)).toBe(
      true
    )
  })
})
