import { NOSTR_FALLBACK_NPUB_COLOR } from '@/constants/nostr'
import {
  buildKind0Content,
  compressMessage,
  decompressMessage,
  deriveNostrKeysFromDescriptor,
  extractInboxRelayUrls,
  generateColorFromNpub,
  getChangedProfileFields,
  getProfileFromKind0Content,
  getPubKeyHexFromNpub,
  parseNostrTransaction
} from '@/utils/nostr'

import { descriptors, nostrKeys, nostrMessages, psbts } from './nostrSamples'

jest.mock('nostr-tools')

describe('parseNostrTransaction', () => {
  it('returns TransactionData for valid PSBT', () => {
    const result = parseNostrTransaction(psbts.simple)
    expect(result).not.toBeNull()
    expect(result?.combinedPsbt).toBe(psbts.simple)
  })

  it('handles PSBT with whitespace', () => {
    const result = parseNostrTransaction(psbts.withWhitespace)
    expect(result).not.toBeNull()
    expect(result?.combinedPsbt).toBe(psbts.withWhitespace.trim())
  })

  it('handles PSBT with newlines', () => {
    const result = parseNostrTransaction(psbts.withNewlines)
    expect(result).not.toBeNull()
    expect(result?.combinedPsbt).toBe(psbts.withNewlines.trim())
  })

  it('returns null for non-PSBT messages', () => {
    const invalidInputs = [
      'Hello, this is a regular message',
      '',
      '   ',
      `Here is a PSBT: ${psbts.simple}`,
      nostrKeys.alice.npub,
      'bitcoin:bc1qtest?amount=0.001'
    ]
    for (const input of invalidInputs) {
      expect(parseNostrTransaction(input)).toBeNull()
    }
  })
})

describe('compressMessage and decompressMessage', () => {
  it('roundtrips simple string', () => {
    const original = 'Hello, World!'
    expect(decompressMessage(compressMessage(original))).toBe(original)
  })

  it('roundtrips label sync message', () => {
    const original = nostrMessages.labelSync
    expect(decompressMessage(compressMessage(original))).toStrictEqual(original)
  })

  it('roundtrips PSBT share message', () => {
    const original = nostrMessages.psbtShare
    expect(decompressMessage(compressMessage(original))).toStrictEqual(original)
  })

  it('roundtrips device announcement', () => {
    const original = nostrMessages.deviceAnnouncement
    expect(decompressMessage(compressMessage(original))).toStrictEqual(original)
  })

  it('roundtrips nested data structures', () => {
    const original = {
      messages: [nostrMessages.labelSync, nostrMessages.psbtShare],
      metadata: { timestamp: 1_704_067_200, version: 1 }
    }
    expect(decompressMessage(compressMessage(original))).toStrictEqual(original)
  })

  it('throws on invalid compressed data', () => {
    expect(() => decompressMessage('invalid-data')).toThrow(
      'incorrect header check'
    )
    expect(() => decompressMessage(nostrKeys.invalid.notBech32)).toThrow(
      'incorrect header check'
    )
  })

  it('compresses large payloads effectively', () => {
    const largePayload = {
      labels: Array.from({ length: 100 }, (_, i) => ({
        label: `Transaction ${i}`,
        ref: `txid${i.toString().padStart(64, '0')}`,
        type: 'tx'
      }))
    }
    const compressed = compressMessage(largePayload)
    expect(compressed.length).toBeLessThan(JSON.stringify(largePayload).length)
    expect(decompressMessage(compressed)).toStrictEqual(largePayload)
  })
})

describe('generateColorFromNpub', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('returns default color for undecodable npub', () => {
    const { nip19 } = require('nostr-tools')
    nip19.decode.mockImplementation(() => {
      throw new Error('Invalid bech32')
    })
    expect(generateColorFromNpub(nostrKeys.invalid.npub)).toBe(
      NOSTR_FALLBACK_NPUB_COLOR
    )
    expect(generateColorFromNpub(nostrKeys.invalid.notBech32)).toBe(
      NOSTR_FALLBACK_NPUB_COLOR
    )
  })

  it('returns valid hex color for valid npub', () => {
    const { nip19 } = require('nostr-tools')
    nip19.decode.mockReturnValue({ data: 'validpubkey', type: 'npub' })
    const color = generateColorFromNpub(nostrKeys.alice.npub)
    expect(color).toMatch(/^#[0-9a-fA-F]{6}$/)
  })

  it('returns deterministic color for same npub', () => {
    const { nip19 } = require('nostr-tools')
    nip19.decode.mockReturnValue({ data: 'validpubkey', type: 'npub' })
    const color1 = generateColorFromNpub(nostrKeys.alice.npub)
    const color2 = generateColorFromNpub(nostrKeys.alice.npub)
    expect(color1).toBe(color2)
  })

  it('returns different colors for different npubs', () => {
    const { nip19 } = require('nostr-tools')
    nip19.decode.mockReturnValue({ data: 'validpubkey', type: 'npub' })
    const colorAlice = generateColorFromNpub(nostrKeys.alice.npub)
    const colorBob = generateColorFromNpub(nostrKeys.bob.npub)
    expect(colorAlice).not.toBe(colorBob)
  })

  it('returns default color for wrong type', () => {
    const { nip19 } = require('nostr-tools')
    nip19.decode.mockReturnValue({ data: 'secretkey', type: 'nsec' })
    const color = generateColorFromNpub(nostrKeys.alice.nsec)
    expect(color).toBe(NOSTR_FALLBACK_NPUB_COLOR)
  })
})

describe('deriveNostrKeysFromDescriptor', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('derives valid keys from singlesig descriptor', async () => {
    const result = await deriveNostrKeysFromDescriptor(
      descriptors.singlesig.external
    )
    expect(result.commonNsec).toMatch(/^nsec1/)
    expect(result.commonNpub).toMatch(/^npub1/)
    expect(result.privateKeyBytes).toBeInstanceOf(Uint8Array)
    expect(result.privateKeyBytes).toHaveLength(32)
  })

  it('derives valid keys from multisig descriptor', async () => {
    const result = await deriveNostrKeysFromDescriptor(
      descriptors.multisig.external
    )
    expect(result.commonNsec).toMatch(/^nsec1/)
    expect(result.commonNpub).toMatch(/^npub1/)
    expect(result.privateKeyBytes).toHaveLength(32)
  })

  it('derives valid keys from mainnet descriptor', async () => {
    const result = await deriveNostrKeysFromDescriptor(
      descriptors.mainnet.external
    )
    expect(result.commonNsec).toMatch(/^nsec1/)
    expect(result.commonNpub).toMatch(/^npub1/)
  })

  it('produces deterministic keys for same descriptor', async () => {
    const result1 = await deriveNostrKeysFromDescriptor(
      descriptors.singlesig.external
    )
    const result2 = await deriveNostrKeysFromDescriptor(
      descriptors.singlesig.external
    )
    expect(result1.commonNsec).toBe(result2.commonNsec)
    expect(result1.commonNpub).toBe(result2.commonNpub)
    expect([...result1.privateKeyBytes]).toStrictEqual([
      ...result2.privateKeyBytes
    ])
  })

  it('produces different keys for different descriptors', async () => {
    const singlesig = await deriveNostrKeysFromDescriptor(
      descriptors.singlesig.external
    )
    const multisig = await deriveNostrKeysFromDescriptor(
      descriptors.multisig.external
    )
    const mainnet = await deriveNostrKeysFromDescriptor(
      descriptors.mainnet.external
    )

    expect(singlesig.commonNsec).not.toBe(multisig.commonNsec)
    expect(singlesig.commonNsec).not.toBe(mainnet.commonNsec)
    expect(multisig.commonNsec).not.toBe(mainnet.commonNsec)
  })

  it('produces same keys for external and internal descriptor of same wallet', async () => {
    // External and internal descriptors share the same hardenedPath and xpubs,
    // only differing in the derivation suffix (/0/* vs /1/*), which is not
    // included in the Nostr key derivation. This is intentional.
    const external = await deriveNostrKeysFromDescriptor(
      descriptors.singlesig.external
    )
    const internal = await deriveNostrKeysFromDescriptor(
      descriptors.singlesig.internal
    )
    expect(external.commonNsec).toBe(internal.commonNsec)
  })
})

describe('extractInboxRelayUrls', () => {
  it('prefers the newest kind 10050 relay tags', () => {
    const urls = extractInboxRelayUrls([
      { created_at: 100, kind: 10_002, tags: [['r', 'wss://old.example']] },
      {
        created_at: 200,
        kind: 10_050,
        tags: [
          ['relay', 'wss://dm1.example'],
          ['relay', 'wss://dm2.example'],
          ['relay', 'wss://dm1.example']
        ]
      }
    ])
    expect(urls).toStrictEqual(['wss://dm1.example', 'wss://dm2.example'])
  })

  it('falls back to kind 10002 r tags when no 10050 exists', () => {
    const urls = extractInboxRelayUrls([
      { created_at: 100, kind: 10_002, tags: [['r', 'wss://nip65.example']] }
    ])
    expect(urls).toStrictEqual(['wss://nip65.example'])
  })

  it('drops non-wss urls and returns empty without relay lists', () => {
    expect(
      extractInboxRelayUrls([
        {
          created_at: 1,
          kind: 10_050,
          tags: [['relay', 'http://insecure.example']]
        }
      ])
    ).toStrictEqual([])
    expect(extractInboxRelayUrls([])).toStrictEqual([])
  })
})

describe('getPubKeyHexFromNpub', () => {
  it('returns the lowercase hex pubkey of an npub', () => {
    const { nip19 } = require('nostr-tools')
    const hex = 'AB'.repeat(32)
    nip19.decode.mockReturnValueOnce({ data: hex, type: 'npub' })
    expect(getPubKeyHexFromNpub(nostrKeys.alice.npub)).toBe(hex.toLowerCase())
  })

  it('returns null for other entities and malformed keys', () => {
    const { nip19 } = require('nostr-tools')
    nip19.decode
      .mockReturnValueOnce({ data: new Uint8Array(32), type: 'nsec' })
      .mockReturnValueOnce({ data: 'abc', type: 'npub' })
      .mockImplementationOnce(() => {
        throw new Error('Invalid bech32')
      })
    expect(getPubKeyHexFromNpub(nostrKeys.alice.nsec)).toBeNull()
    expect(getPubKeyHexFromNpub(nostrKeys.alice.npub)).toBeNull()
    expect(getPubKeyHexFromNpub(nostrKeys.invalid.notBech32)).toBeNull()
  })
})

describe('getProfileFromKind0Content', () => {
  it('reads the profile fields of kind 0 content', () => {
    expect(
      getProfileFromKind0Content(
        JSON.stringify({
          about: 'Bitcoin builder',
          lud16: 'me@example.com',
          name: 'Satoshi'
        })
      )
    ).toStrictEqual({
      about: 'Bitcoin builder',
      banner: undefined,
      displayName: 'Satoshi',
      lud16: 'me@example.com',
      nip05: undefined,
      picture: undefined
    })
  })

  it('returns null when the content is not a JSON object', () => {
    expect(getProfileFromKind0Content('null')).toBeNull()
    expect(getProfileFromKind0Content('["Satoshi"]')).toBeNull()
    expect(getProfileFromKind0Content('not json')).toBeNull()
  })

  it('drops non-http picture and banner URLs', () => {
    const jsScheme = ['javascript', 'alert(1)'].join(':')
    expect(
      getProfileFromKind0Content(
        JSON.stringify({
          banner: 'file:///etc/passwd',
          name: 'Satoshi',
          picture: jsScheme
        })
      )
    ).toStrictEqual({
      about: undefined,
      banner: undefined,
      displayName: 'Satoshi',
      lud16: undefined,
      nip05: undefined,
      picture: undefined
    })
  })
})

describe('getChangedProfileFields', () => {
  it('returns only the fields that changed, with cleared ones as undefined', () => {
    expect(
      getChangedProfileFields(
        { displayName: 'Satoshi', lud16: 'old@ln.tips', nip05: 'a@b.c' },
        { displayName: 'Satoshi', lud16: '', nip05: 'new@b.c' }
      )
    ).toStrictEqual({ lud16: undefined, nip05: 'new@b.c' })
  })

  it('treats empty and missing values as the same', () => {
    expect(getChangedProfileFields({ banner: '' }, {})).toStrictEqual({})
  })
})

describe('buildKind0Content', () => {
  it('writes the changed fields when there is no published profile', () => {
    expect(
      JSON.parse(
        buildKind0Content(undefined, {
          displayName: 'Satoshi',
          picture: 'https://example.com/avatar.png'
        })
      )
    ).toStrictEqual({
      display_name: 'Satoshi',
      name: 'Satoshi',
      picture: 'https://example.com/avatar.png'
    })
  })

  it('leaves fields that did not change untouched', () => {
    const latest = JSON.stringify({
      about: 'bitcoiner',
      display_name: 'Satoshi Nakamoto',
      lud16: 'satoshi@ln.tips',
      name: 'satoshi'
    })
    expect(
      JSON.parse(buildKind0Content(latest, { nip05: 'satoshi@example.com' }))
    ).toStrictEqual({
      about: 'bitcoiner',
      display_name: 'Satoshi Nakamoto',
      lud16: 'satoshi@ln.tips',
      name: 'satoshi',
      nip05: 'satoshi@example.com'
    })
  })

  it('removes fields that were cleared', () => {
    const latest = JSON.stringify({ about: 'bitcoiner', lud16: 'old@ln.tips' })
    expect(
      JSON.parse(buildKind0Content(latest, { lud16: undefined }))
    ).toStrictEqual({ about: 'bitcoiner' })
  })

  it('drops the username fallback when the display name is cleared', () => {
    const latest = JSON.stringify({ name: 'satoshi', username: 'satoshi' })
    expect(
      JSON.parse(buildKind0Content(latest, { displayName: undefined }))
    ).toStrictEqual({})
  })

  it('ignores published content that is not a JSON object', () => {
    expect(JSON.parse(buildKind0Content('not json', {}))).toStrictEqual({})
    expect(JSON.parse(buildKind0Content('[1,2]', {}))).toStrictEqual({})
  })
})
