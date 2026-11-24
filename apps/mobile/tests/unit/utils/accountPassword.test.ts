// Envelopes must really encrypt and authenticate, so overlay node:crypto
// ciphers on the shared quick-crypto mock (it stubs them with fixed buffers).
jest.mock<typeof import('react-native-quick-crypto')>(
  'react-native-quick-crypto',
  () => {
    const nodeCrypto = jest.requireActual('node:crypto')
    const shared = jest.requireActual(
      '../../../__mocks__/react-native-quick-crypto'
    ).default
    return {
      Buffer: jest.requireActual('node:buffer').Buffer,
      __esModule: true,
      default: {
        ...shared,
        createCipheriv: (alg: string, key: Uint8Array, iv: Uint8Array) =>
          nodeCrypto.createCipheriv(alg, key, iv),
        createDecipheriv: (alg: string, key: Uint8Array, iv: Uint8Array) =>
          nodeCrypto.createDecipheriv(alg, key, iv)
      }
    }
  }
)

import { __store as secureStore } from 'expo-secure-store'

import { ACCOUNT_PASSWORD_JOURNAL_PREFIX } from '@/config/auth'
import { getKeySecret, setItem, storeKeySecret } from '@/storage/encrypted'
import type { Key, Secret } from '@/types/models/Account'
import { SecretSchema } from '@/types/models/Account'
import {
  applyPendingAccountPasswordChange,
  changeAccountPassword,
  isAccountPasswordProtected,
  removeAccountPassword,
  setAccountPassword,
  unlockAccountSecrets,
  verifyAccountPassword
} from '@/utils/accountPassword'
import type { PublicFieldsResolver } from '@/utils/accountPassword'
import { aesDecrypt, aesEncrypt, randomIv } from '@/utils/crypto'
import { getPin } from '@/utils/pin'
import { listPinSecretSlots, rekeyPinSecrets } from '@/utils/pinRekey'

jest.mock<typeof import('@/utils/pin')>('@/utils/pin', () => ({
  ...jest.requireActual<typeof import('@/utils/pin')>('@/utils/pin'),
  getPin: jest.fn()
}))

const PIN = 'a'.repeat(64)
const PASSWORD = 'Correct-Horse9'
const OTHER_PASSWORD = 'Battery-Staple7'
const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const XPUB = 'xpub-of-the-seed'
const ACCOUNT_ID = 'acc-1'

const resolvePublic: PublicFieldsResolver = (_key, secret) =>
  Promise.resolve({
    publicFields: {
      extendedPublicKey: XPUB,
      fingerprint: secret.fingerprint
    },
    walletDescriptors: ['wpkh(xpub/0/*)', 'wpkh(xpub/1/*)']
  })

function key(index: number): Key {
  return { creationType: 'importMnemonic', index, iv: '', secret: '' }
}

function account(keyCount = 1) {
  return {
    id: ACCOUNT_ID,
    keys: Array.from({ length: keyCount }, (_, index) => key(index))
  }
}

async function storeSecret(keyIndex: number, secret: Secret) {
  const iv = randomIv()
  const cipher = await aesEncrypt(JSON.stringify(secret), PIN, iv)
  await storeKeySecret(ACCOUNT_ID, keyIndex, cipher, iv)
}

async function readSecret(keyIndex: number): Promise<Secret> {
  const stored = await getKeySecret(ACCOUNT_ID, keyIndex)
  if (!stored) {
    throw new Error('missing secret')
  }
  return SecretSchema.parse(
    JSON.parse(await aesDecrypt(stored.secret, PIN, stored.iv))
  )
}

describe('account password', () => {
  beforeEach(() => {
    for (const storeKey of Object.keys(secureStore)) {
      delete secureStore[storeKey]
    }
    jest.mocked(getPin).mockResolvedValue(PIN)
  })

  it('seals the private keys and keeps only public fields readable', async () => {
    await storeSecret(0, { fingerprint: 'f00dbabe', mnemonic: MNEMONIC })

    await setAccountPassword(account(), PASSWORD, resolvePublic)

    const stored = await readSecret(0)
    expect(stored.mnemonic).toBeUndefined()
    expect(stored.passphrase).toBeUndefined()
    expect(stored.extendedPublicKey).toBe(XPUB)
    expect(stored.fingerprint).toBe('f00dbabe')
    expect(stored.walletDescriptors).toStrictEqual([
      'wpkh(xpub/0/*)',
      'wpkh(xpub/1/*)'
    ])
    expect(stored.locked?.cipher).not.toContain('abandon')
    await expect(isAccountPasswordProtected(account())).resolves.toBe(true)
  })

  it('opens the original secret with the right password', async () => {
    const original: Secret = {
      fingerprint: 'f00dbabe',
      mnemonic: MNEMONIC,
      passphrase: 'bip39'
    }
    await storeSecret(0, original)
    await setAccountPassword(account(), PASSWORD, resolvePublic)

    await expect(
      unlockAccountSecrets(account(), PASSWORD)
    ).resolves.toStrictEqual([original])
  })

  it('returns null and never a seed on a wrong password', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD, resolvePublic)

    await expect(
      unlockAccountSecrets(account(), OTHER_PASSWORD)
    ).resolves.toBeNull()
    await expect(
      verifyAccountPassword(account(), OTHER_PASSWORD)
    ).resolves.toBe(false)
  })

  it('leaves keys without private material untouched', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await storeSecret(1, { extendedPublicKey: 'xpub-cosigner' })

    await setAccountPassword(account(2), PASSWORD, resolvePublic)

    await expect(readSecret(1)).resolves.toStrictEqual({
      extendedPublicKey: 'xpub-cosigner'
    })
    const opened = await unlockAccountSecrets(account(2), PASSWORD)
    expect(opened?.[1]).toStrictEqual({ extendedPublicKey: 'xpub-cosigner' })
  })

  it('refuses an account with no private keys to protect', async () => {
    await storeSecret(0, { extendedPublicKey: 'xpub-watch' })

    await expect(
      setAccountPassword(account(), PASSWORD, resolvePublic)
    ).rejects.toThrow('no private keys')
  })

  it('refuses to seal an account twice', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD, resolvePublic)

    await expect(
      setAccountPassword(account(), OTHER_PASSWORD, resolvePublic)
    ).rejects.toThrow('already password protected')
  })

  it('changes the password', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD, resolvePublic)

    await expect(
      changeAccountPassword(account(), PASSWORD, OTHER_PASSWORD, resolvePublic)
    ).resolves.toBe(true)

    await expect(verifyAccountPassword(account(), PASSWORD)).resolves.toBe(
      false
    )
    const opened = await unlockAccountSecrets(account(), OTHER_PASSWORD)
    expect(opened?.[0].mnemonic).toBe(MNEMONIC)
  })

  it('keeps the old password when the current one is wrong', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD, resolvePublic)

    await expect(
      changeAccountPassword(
        account(),
        'Wrong-Pass1',
        OTHER_PASSWORD,
        resolvePublic
      )
    ).resolves.toBe(false)
    await expect(verifyAccountPassword(account(), PASSWORD)).resolves.toBe(true)
  })

  it('removes the password and restores the original secret', async () => {
    await storeSecret(0, { fingerprint: 'f00dbabe', mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD, resolvePublic)

    await expect(removeAccountPassword(account(), PASSWORD)).resolves.toBe(true)

    await expect(readSecret(0)).resolves.toStrictEqual({
      fingerprint: 'f00dbabe',
      mnemonic: MNEMONIC
    })
    await expect(isAccountPasswordProtected(account())).resolves.toBe(false)
  })

  it('finishes a change cut short by a crash before reading', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await storeSecret(1, { mnemonic: MNEMONIC })
    const next = JSON.stringify({ extendedPublicKey: 'after-crash' })
    const iv = randomIv()
    const journal = await aesEncrypt(
      JSON.stringify({ next: [next, next] }),
      PIN,
      iv
    )
    await setItem(
      `${ACCOUNT_PASSWORD_JOURNAL_PREFIX}.${ACCOUNT_ID}`,
      JSON.stringify({ iv, secret: journal })
    )

    await applyPendingAccountPasswordChange(account(2), PIN)

    await expect(readSecret(0)).resolves.toStrictEqual({
      extendedPublicKey: 'after-crash'
    })
    await expect(readSecret(1)).resolves.toStrictEqual({
      extendedPublicKey: 'after-crash'
    })
  })

  it('survives a PIN change without the password', async () => {
    const newPin = 'b'.repeat(64)
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD, resolvePublic)

    await rekeyPinSecrets(PIN, newPin, listPinSecretSlots([account()], []))
    jest.mocked(getPin).mockResolvedValue(newPin)

    const opened = await unlockAccountSecrets(account(), PASSWORD)
    expect(opened?.[0].mnemonic).toBe(MNEMONIC)
  })

  it('keeps the journal encrypted under the PIN', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD, resolvePublic)
    await removeAccountPassword(account(), PASSWORD)

    const leftovers = Object.values(secureStore).join('')
    expect(leftovers).not.toContain('abandon')
  })
})
