import * as nodeCrypto from 'node:crypto'
import { createCipheriv, createHash, randomBytes } from 'node:crypto'

import QuickCrypto from 'react-native-quick-crypto'

import { required } from '@/tests/utils/required'
import {
  decryptAesGcmBytes,
  fetchAndDecryptChatImage,
  isEncryptedChatImageContent,
  normalizeDataImageUri,
  parseChatMessageImages,
  parseEncryptedChatImageContent,
  parseNip17ImageRumor,
  serializeEncryptedChatImage
} from '@/utils/nostrChatImages'

const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const TINY_PNG_URI = `data:image/png;base64,${TINY_PNG_B64}`

describe('parseChatMessageImages', () => {
  it('extracts plain https image URLs and strips them from the text', () => {
    const url = 'https://cdn.example.com/chart.png'
    const parsed = parseChatMessageImages(`Look at this:\n${url}`)
    expect(parsed.images).toStrictEqual([{ kind: 'uri', uri: url }])
    expect(parsed.text).toBe('Look at this:')
  })

  it('extracts markdown image syntax for https URLs', () => {
    const url = 'https://cdn.example.com/photo.jpg?w=800'
    const parsed = parseChatMessageImages(`![chart](${url})`)
    expect(parsed.images).toStrictEqual([{ kind: 'uri', uri: url }])
    expect(parsed.text).toBe('')
  })

  it('extracts bare and markdown base64 data:image URIs', () => {
    const parsedBare = parseChatMessageImages(`QR:\n${TINY_PNG_URI}`)
    expect(parsedBare.images).toStrictEqual([
      { kind: 'uri', uri: TINY_PNG_URI }
    ])
    expect(parsedBare.text).toBe('QR:')

    const parsedMd = parseChatMessageImages(`![qr](${TINY_PNG_URI})`)
    expect(parsedMd.images).toStrictEqual([{ kind: 'uri', uri: TINY_PNG_URI }])
    expect(parsedMd.text).toBe('')
  })

  it('normalizes url-safe base64 data:image URIs', () => {
    const urlSafe = `data:image/png;base64,${TINY_PNG_B64.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`
    expect(normalizeDataImageUri(urlSafe)).toBe(TINY_PNG_URI)
    const parsed = parseChatMessageImages(urlSafe)
    expect(parsed.images).toStrictEqual([{ kind: 'uri', uri: TINY_PNG_URI }])
  })

  it('ignores non-image URLs and svg data URIs', () => {
    const parsed = parseChatMessageImages(
      'See https://example.com/docs and data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='
    )
    expect(parsed.images).toStrictEqual([])
    expect(parsed.text).toContain('https://example.com/docs')
  })

  it('rejects serialized encrypted chat images with non-image mime or non-https fallbacks', () => {
    const key = randomBytes(32).toString('hex')
    const nonce = randomBytes(12).toString('hex')
    const badMime = `ss-nip17-file:${JSON.stringify({
      algorithm: 'aes-gcm',
      fallbacks: [],
      key,
      mime: 'text/html',
      nonce,
      url: 'https://nostr.download/blob'
    })}`
    expect(parseEncryptedChatImageContent(badMime)).toBeNull()

    const jsUrl = ['javascript', 'alert(1)'].join(':')
    const mixedFallbacks = `ss-nip17-file:${JSON.stringify({
      algorithm: 'aes-gcm',
      fallbacks: [jsUrl, 'https://cdn.example/blob'],
      key,
      mime: 'image/png',
      nonce,
      url: 'https://nostr.download/blob'
    })}`
    expect(
      parseEncryptedChatImageContent(mixedFallbacks)?.fallbacks
    ).toStrictEqual(['https://cdn.example/blob'])
  })

  it('parses serialized NIP-17 kind 15 encrypted images', () => {
    const key = randomBytes(32).toString('hex')
    const nonce = randomBytes(12).toString('hex')
    const file = parseNip17ImageRumor('https://nostr.download/blob', [
      ['file-type', 'image/png'],
      ['encryption-algorithm', 'aes-gcm'],
      ['decryption-key', key],
      ['decryption-nonce', nonce]
    ])
    const serialized = serializeEncryptedChatImage(required(file))
    expect(isEncryptedChatImageContent(serialized)).toBe(true)
    expect(parseEncryptedChatImageContent(serialized)).toStrictEqual(file)

    const parsed = parseChatMessageImages(serialized)
    expect(parsed.images).toStrictEqual([{ file, kind: 'encrypted' }])
    expect(parsed.text).toBe('')
  })
})

describe('parseNip17ImageRumor', () => {
  const key = randomBytes(32).toString('hex')
  const nonce = randomBytes(12).toString('hex')

  it('rejects non-https URLs, non-images, and bad keys', () => {
    expect(
      parseNip17ImageRumor('http://insecure.example/a', [
        ['file-type', 'image/png'],
        ['encryption-algorithm', 'aes-gcm'],
        ['decryption-key', key],
        ['decryption-nonce', nonce]
      ])
    ).toBeNull()

    expect(
      parseNip17ImageRumor('https://cdn.example/a', [
        ['file-type', 'application/pdf'],
        ['encryption-algorithm', 'aes-gcm'],
        ['decryption-key', key],
        ['decryption-nonce', nonce]
      ])
    ).toBeNull()

    expect(
      parseNip17ImageRumor('https://cdn.example/a', [
        ['file-type', 'image/png'],
        ['encryption-algorithm', 'aes-gcm'],
        ['decryption-key', 'too-short'],
        ['decryption-nonce', nonce]
      ])
    ).toBeNull()
  })

  it('accepts base64url keys and nonces', () => {
    const keyB64 = randomBytes(32).toString('base64url')
    const nonceB64 = randomBytes(12).toString('base64url')
    const file = parseNip17ImageRumor('https://cdn.example/blob', [
      ['file-type', 'image/webp'],
      ['encryption-algorithm', 'aes-gcm'],
      ['decryption-key', keyB64],
      ['decryption-nonce', nonceB64],
      ['fallback', 'https://backup.example/blob'],
      ['fallback', 'http://ignored.example/blob']
    ])
    expect(file?.fallbacks).toStrictEqual(['https://backup.example/blob'])
  })
})

describe('fetchAndDecryptChatImage', () => {
  beforeEach(() => {
    jest
      .spyOn(QuickCrypto, 'createDecipheriv')
      .mockImplementation((algorithm, key, iv) =>
        nodeCrypto.createDecipheriv(
          algorithm as nodeCrypto.CipherGCMTypes,
          key as nodeCrypto.CipherKey,
          iv as nodeCrypto.BinaryLike
        )
      )
    jest
      .spyOn(QuickCrypto, 'createHash')
      .mockImplementation((algorithm) => nodeCrypto.createHash(algorithm))
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('downloads, verifies hashes, and decrypts AES-GCM ciphertext to a data URI', async () => {
    const plaintext = Buffer.from(TINY_PNG_B64, 'base64')
    const key = randomBytes(32)
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    const body = Buffer.concat([cipher.update(plaintext), cipher.final()])
    const ciphertext = Buffer.concat([body, cipher.getAuthTag()])
    const x = createHash('sha256').update(ciphertext).digest('hex')
    const ox = createHash('sha256').update(plaintext).digest('hex')

    expect(
      Buffer.from(
        decryptAesGcmBytes(
          new Uint8Array(ciphertext),
          new Uint8Array(key),
          new Uint8Array(nonce)
        )
      )
    ).toStrictEqual(plaintext)

    jest.spyOn(global, 'fetch').mockResolvedValue({
      arrayBuffer: async () =>
        ciphertext.buffer.slice(
          ciphertext.byteOffset,
          ciphertext.byteOffset + ciphertext.byteLength
        ),
      headers: new Headers({ 'content-length': String(ciphertext.byteLength) }),
      ok: true,
      status: 200
    } as Response)

    const uri = await fetchAndDecryptChatImage({
      algorithm: 'aes-gcm',
      fallbacks: [],
      key: key.toString('hex'),
      mime: 'image/png',
      nonce: nonce.toString('hex'),
      ox,
      url: 'https://nostr.download/blob',
      x
    })
    expect(uri).toBe(TINY_PNG_URI)
  })

  it('rejects tampered ciphertext when x hash does not match', async () => {
    const key = randomBytes(32)
    const nonce = randomBytes(12)
    const ciphertext = randomBytes(64)

    jest.spyOn(global, 'fetch').mockResolvedValue({
      arrayBuffer: async () =>
        ciphertext.buffer.slice(
          ciphertext.byteOffset,
          ciphertext.byteOffset + ciphertext.byteLength
        ),
      headers: new Headers({ 'content-length': String(ciphertext.byteLength) }),
      ok: true,
      status: 200
    } as Response)

    await expect(
      fetchAndDecryptChatImage({
        algorithm: 'aes-gcm',
        fallbacks: [],
        key: key.toString('hex'),
        mime: 'image/png',
        nonce: nonce.toString('hex'),
        url: 'https://nostr.download/blob',
        x: '0'.repeat(64)
      })
    ).rejects.toThrow('Ciphertext hash mismatch')
  })
})
