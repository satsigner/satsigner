import { decodeCryptoOutputCbor } from '@/utils/cryptoOutput'
import { decodeURGeneric } from '@/utils/ur'

const VECTOR_1_HEX =
  'd90193d90132a103582102c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5'

const VECTOR_2_HEX =
  'd90190d90194d90132a103582103fff97bd5755eeea420453a14355235d382f6472f8568a18b2f057a1460297556'

const VECTOR_4_HEX =
  'd90193d9012fa503582102d2b36900396c9282fa14628566582f206a5dd0bcc8d5e892611806cafb0301f0045820637807030d55d01f9a0cb3a7839515d796bd07706386a6eddf06cc29a65a0e2906d90130a30186182cf500f500f5021ad34db33f030407d90130a1018401f480f4081a78412e3a'

const VECTOR_4_CHILD_PAIR_HEX = VECTOR_4_HEX.replace(
  '07d90130a1018401f480f4',
  '07d90130a101838400f401f480f4'
)

const VECTOR_4_UR =
  'ur:crypto-output/taadmutaaddlonaxhdclaotdqdinaeesjzmolfzsbbidlpiyhddlcximhltirfsptlvsmohscsamsgzoaxadwtaahdcxiaksataxbtgotictnybnqdoslsmdbztsmtryatjoialnolweuramsfdtolhtbadtamtaaddyotadlncsdwykaeykaeykaocytegtqdfhaxaaattaaddyoyadlradwklawkaycyksfpdmftkiiozsfd'

const OUTPUT_DESCRIPTOR_V3_PK_HEX =
  'd99d74a20166706b284030290281d99d72a103582103e220e776d811c44075a4a260734445c8967865f5357ba98ead3bc6a6552c36f2'

describe('crypto-output descriptors', () => {
  it('decodes pkh(compressed pubkey)', () => {
    const descriptor = decodeCryptoOutputCbor(Buffer.from(VECTOR_1_HEX, 'hex'))
    expect(descriptor).toBe(
      'pkh(02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5)'
    )
  })

  it('decodes nested sh(wpkh(...))', () => {
    const descriptor = decodeCryptoOutputCbor(Buffer.from(VECTOR_2_HEX, 'hex'))
    expect(descriptor).toBe(
      'sh(wpkh(03fff97bd5755eeea420453a14355235d382f6472f8568a18b2f057a1460297556))'
    )
  })

  it('decodes an HD key with origin and children', () => {
    const descriptor = decodeCryptoOutputCbor(Buffer.from(VECTOR_4_HEX, 'hex'))
    expect(descriptor).toMatch(
      /^pkh\(\[d34db33f\/44'\/0'\/0'\]xpub[a-zA-Z0-9]+\/1\/\*\)$/
    )
  })

  it('decodes a UR:crypto-output fragment to a descriptor', () => {
    const decoded = decodeURGeneric(VECTOR_4_UR)
    expect(decoded.startsWith("pkh([d34db33f/44'/0'/0']xpub")).toBe(true)
    expect(decoded.endsWith('/1/*)')).toBe(true)
  })

  it('substitutes @0 placeholders in BCR-2023-010 output-descriptor v3', () => {
    const descriptor = decodeCryptoOutputCbor(
      Buffer.from(OUTPUT_DESCRIPTOR_V3_PK_HEX, 'hex')
    )
    expect(descriptor).toBe(
      'pk(03e220e776d811c44075a4a260734445c8967865f5357ba98ead3bc6a6552c36f2)'
    )
  })

  it('decodes a child-pair component as <0;1>/*', () => {
    const descriptor = decodeCryptoOutputCbor(
      Buffer.from(VECTOR_4_CHILD_PAIR_HEX, 'hex')
    )
    expect(descriptor).toMatch(
      /^pkh\(\[d34db33f\/44'\/0'\/0'\]xpub[a-zA-Z0-9]+\/<0;1>\/\*\)$/
    )
  })

  it('defaults omitted children to <0;1>/* for account-level HD keys', () => {
    const withoutChildren = VECTOR_4_HEX.replace(
      'a5035821',
      'a4035821'
    ).replace('07d90130a1018401f480f4', '')
    const descriptor = decodeCryptoOutputCbor(
      Buffer.from(withoutChildren, 'hex')
    )
    expect(descriptor).toMatch(
      /^pkh\(\[d34db33f\/44'\/0'\/0'\]xpub[a-zA-Z0-9]+\/<0;1>\/\*\)$/
    )
  })

  it('does not append /<0;1>/* inside BCR-2023-010 output-descriptor v3 placeholders', () => {
    // source = "wpkh(@0/<0;1>/*)" (16 chars = 0x70) with 1 HD key that has origin but no children
    const hdkeyWithoutChildren = VECTOR_4_HEX.slice(12)
      .replace('a5035821', 'a4035821')
      .replace('07d90130a1018401f480f4', '')
    const sourceHex = Buffer.from('wpkh(@0/<0;1>/*)', 'utf8').toString('hex')
    const cborHex = `d99d74a20170${sourceHex}0281d9012f${hdkeyWithoutChildren}`
    const descriptor = decodeCryptoOutputCbor(Buffer.from(cborHex, 'hex'))
    expect(descriptor).toMatch(
      /^wpkh\(\[d34db33f\/44'\/0'\/0'\]xpub[a-zA-Z0-9]+\/<0;1>\/\*\)$/
    )
  })

  it('rejects output-descriptor v3 when a placeholder index is missing', () => {
    // source = "pk(@1)" (6 chars = 0x66) with only 1 key in keys array
    const missingKeyHex = OUTPUT_DESCRIPTOR_V3_PK_HEX.replace('4030', '4031')
    expect(decodeCryptoOutputCbor(Buffer.from(missingKeyHex, 'hex'))).toBeNull()
  })

  it('rejects output-descriptor v3 with unresolved placeholders when keys are empty or omitted', () => {
    // TAG_OUTPUT_DESCRIPTOR_V3 (0x9d74) -> { 1: "pk(@0)", 2: [] }
    const emptyKeysHex = 'd99d74a20166706b284030290280'
    expect(decodeCryptoOutputCbor(Buffer.from(emptyKeysHex, 'hex'))).toBeNull()

    // TAG_OUTPUT_DESCRIPTOR_V3 (0x9d74) -> { 1: "pk(@0)" } (field 2 omitted)
    const omittedKeysHex = 'd99d74a10166706b28403029'
    expect(
      decodeCryptoOutputCbor(Buffer.from(omittedKeysHex, 'hex'))
    ).toBeNull()
  })

  it('preserves literal output-descriptor v3 without placeholders when keys are omitted', () => {
    // TAG_OUTPUT_DESCRIPTOR_V3 (0x9d74) -> { 1: "raw(51)" }
    const literalHex = `d99d74a10167${Buffer.from('raw(51)', 'utf8').toString('hex')}`
    expect(decodeCryptoOutputCbor(Buffer.from(literalHex, 'hex'))).toBe(
      'raw(51)'
    )
  })

  it('rejects private EC keys inside TAG_TAPROOT instead of emitting raw private hex', () => {
    // TAG_TAPROOT (0x0199) -> TAG_ECKEY (0x0132) -> { 2: true, 3: 32-byte private key }
    const privKeyHex = '11'.repeat(32)
    const cborHex = `d90199d90132a202f5035820${privKeyHex}`
    expect(decodeCryptoOutputCbor(Buffer.from(cborHex, 'hex'))).toBeNull()
  })

  it('rejects non-secp256k1 EC keys', () => {
    // TAG_PUBLIC_KEY_HASH (0x0193) -> TAG_ECKEY (0x0132) -> { 1: 1 (non-secp256k1), 3: 33-byte pubkey }
    const pubKeyHex = `02${'22'.repeat(32)}`
    const cborHex = `d90193d90132a20101035821${pubKeyHex}`
    expect(decodeCryptoOutputCbor(Buffer.from(cborHex, 'hex'))).toBeNull()
  })
})
