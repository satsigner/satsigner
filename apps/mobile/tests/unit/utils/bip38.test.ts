import bs58check from 'bs58check'

import { decryptBip38, isBip38 } from '@/utils/bip38'
import { encodeWif } from '@/utils/wif'

// Official BIP-0038 specification test vectors:
// https://github.com/bitcoin/bips/blob/master/bip-0038.mediawiki
describe('isBip38', () => {
  it('recognizes valid BIP38 strings (non-EC-multiply and EC-multiply)', () => {
    expect(
      isBip38('6PRVWUbkzzsbcVac2qwfssoUJAN1Xhrg6bNk8J7Nzm5H7kxEbn2Nh2ZoGg')
    ).toBe(true)
    expect(
      isBip38('6PYNKZ1EAgYgmQfmNVamxyXVWHzK5s6DGhwP4J5o44cvXdoY7sRzhtpUeo')
    ).toBe(true)
    expect(
      isBip38('6PnQWZSuoc4FN56j222014651911035638411641511101110111011101')
    ).toBe(false)
  })

  it('rejects plain WIFs, addresses, and corrupted checksums', () => {
    expect(isBip38('5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ')).toBe(
      false
    )
    expect(
      isBip38('KwdMAjGmerYanjeui5SHS7JkmpZvVipYvB2LJGU1ZxJwYvP98617')
    ).toBe(false)
    expect(
      isBip38('6PRVWUbkzzsbcVac2qwfssoUJAN1Xhrg6bNk8J7Nzm5H7kxEbn2Nh2ZoGX')
    ).toBe(false)
    expect(isBip38('')).toBe(false)
  })

  it('turns away text longer than a BIP38 key without decoding it', () => {
    const decode = jest.spyOn(bs58check, 'decode')

    expect(isBip38(`6P${'z'.repeat(40_000)}`)).toBe(false)
    expect(decode).not.toHaveBeenCalled()
    decode.mockRestore()
  })
})

describe('decryptBip38', () => {
  it('decrypts a key encrypted with an empty passphrase', async () => {
    const encrypted =
      '6PYW57v4FtocZUfNMLTn8fzg6X26AanfcN4jxWMVtArvbzYiHaFqBqpTe3'

    await expect(decryptBip38(encrypted, '')).resolves.toMatchObject({
      ok: true
    })
    await expect(decryptBip38(encrypted, 'x')).resolves.toStrictEqual({
      ok: false,
      reason: 'wrongPassphrase'
    })
  })

  it('decrypts non-EC-multiply uncompressed keys (BIP38 vector 1)', async () => {
    const result = await decryptBip38(
      '6PRVWUbkzzsbcVac2qwfssoUJAN1Xhrg6bNk8J7Nzm5H7kxEbn2Nh2ZoGg',
      'TestingOneTwoThree'
    )
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.compressed).toBe(false)
    expect(encodeWif(result.privateKeyHex, 'bitcoin', result.compressed)).toBe(
      '5KN7MzqK5wt2TP1fQCYyHBtDrXdJuXbUzm4A9rKAteGu3Qi5CVR'
    )
  })

  it('decrypts non-EC-multiply compressed keys (BIP38 vector 3)', async () => {
    const result = await decryptBip38(
      '6PYNKZ1EAgYgmQfmNVamxyXVWHzK5s6DGhwP4J5o44cvXdoY7sRzhtpUeo',
      'TestingOneTwoThree'
    )
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.compressed).toBe(true)
    expect(encodeWif(result.privateKeyHex, 'bitcoin', result.compressed)).toBe(
      'L44B5gGEpqEDRS9vVPz7QT35jcBG2r3CZwSwQ4fCewXAhAhqGVpP'
    )
  })

  it('normalizes Unicode passphrases using NFC (BIP38 vector 3)', async () => {
    const result = await decryptBip38(
      '6PRW5o9FLp4gJDDVqJQKJFTpMvdsSGJxMYHtHaQBF3ooa8mwD69bapcDQn',
      '\u03D2\u0301\u0000\uD801\uDC00\uD83D\uDCA9'
    )
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.compressed).toBe(false)
    expect(encodeWif(result.privateKeyHex, 'bitcoin', result.compressed)).toBe(
      '5Jajm8eQ22H3pGWLEVCXyvND8dQZhiQhoLJNKjYXk9roUFTMSZ4'
    )
  })

  it('decrypts EC-multiply keys without lot and sequence numbers', async () => {
    const result = await decryptBip38(
      '6PfQu77ygVyJLZjfvMLyhLMQbYnu5uguoJJ4kMCLqWwPEdfpwANVS76gTX',
      'TestingOneTwoThree'
    )
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.compressed).toBe(false)
    expect(encodeWif(result.privateKeyHex, 'bitcoin', result.compressed)).toBe(
      '5K4caxezwjGCGfnoPTZ8tMcJBLB7Jvyjv4xxeacadhq8nLisLR2'
    )
  })

  it('decrypts EC-multiply keys with lot and sequence numbers', async () => {
    const result = await decryptBip38(
      '6PgNBNNzDkKdhkT6uJntUXwwzQV8Rr2tZcbkDcuC9DZRsS6AtHts4Ypo1j',
      'MOLON LABE'
    )
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.compressed).toBe(false)
    expect(encodeWif(result.privateKeyHex, 'bitcoin', result.compressed)).toBe(
      '5JLdxTtcTHcfYcmJsNVy1v2PMDx432JPoYcBTVVRHpPaxUrdtf8'
    )
  })

  it('reports wrongPassphrase when passphrase does not match', async () => {
    const result = await decryptBip38(
      '6PRVWUbkzzsbcVac2qwfssoUJAN1Xhrg6bNk8J7Nzm5H7kxEbn2Nh2ZoGg',
      'WrongPassphrase'
    )
    expect(result).toStrictEqual({ ok: false, reason: 'wrongPassphrase' })
  })

  it('reports invalid for malformed BIP38 input', async () => {
    const result = await decryptBip38('not-a-bip38-key', 'TestingOneTwoThree')
    expect(result).toStrictEqual({ ok: false, reason: 'invalid' })
  })
})
