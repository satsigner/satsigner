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

import {
  deleteAllKeySecrets,
  getKeySecret,
  storeAccountPasswordJournal,
  storeKeySecret
} from '@/storage/encrypted'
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
const DESCRIPTOR = 'wpkh(xpub/0/*)'
const ACCOUNT_ID = 'acc-1'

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

  it('seals everything and leaves no xpub, descriptor or fingerprint readable with PIN alone', async () => {
    await storeSecret(0, {
      extendedPublicKey: XPUB,
      externalDescriptor: DESCRIPTOR,
      fingerprint: 'f00dbabe',
      mnemonic: MNEMONIC
    })

    await setAccountPassword(account(), PASSWORD)

    const stored = await readSecret(0)
    expect(stored.mnemonic).toBeUndefined()
    expect(stored.passphrase).toBeUndefined()
    expect(stored.extendedPublicKey).toBeUndefined()
    expect(stored.externalDescriptor).toBeUndefined()
    expect(stored.internalDescriptor).toBeUndefined()
    expect(stored.fingerprint).toBeUndefined()
    expect(stored.locked?.cipher).not.toContain('abandon')
    expect(stored.locked?.cipher).not.toContain(XPUB)
    expect(stored.locked?.cipher).not.toContain(DESCRIPTOR)
    await expect(isAccountPasswordProtected(account())).resolves.toBe(true)
  })

  it('opens the original secret with the right password', async () => {
    const original: Secret = {
      extendedPublicKey: XPUB,
      externalDescriptor: DESCRIPTOR,
      fingerprint: 'f00dbabe',
      mnemonic: MNEMONIC,
      passphrase: 'bip39'
    }
    await storeSecret(0, original)
    await setAccountPassword(account(), PASSWORD)

    await expect(
      unlockAccountSecrets(account(), PASSWORD)
    ).resolves.toStrictEqual([original])
  })

  it('opens a locked stub with empty keys array by probing SecureStore slots', async () => {
    const original: Secret = { extendedPublicKey: XPUB, mnemonic: MNEMONIC }
    await storeSecret(0, original)
    await setAccountPassword(account(), PASSWORD)

    await expect(
      unlockAccountSecrets({ id: ACCOUNT_ID, keys: [] }, PASSWORD)
    ).resolves.toStrictEqual([original])
  })

  it('returns null and never a seed on a wrong password', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD)

    await expect(
      unlockAccountSecrets(account(), OTHER_PASSWORD)
    ).resolves.toBeNull()
    await expect(
      verifyAccountPassword(account(), OTHER_PASSWORD)
    ).resolves.toBe(false)
  })

  it('also seals xpub-only cosigner and watch-only keys', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await storeSecret(1, { extendedPublicKey: 'xpub-cosigner' })

    await setAccountPassword(account(2), PASSWORD)

    const storedCosigner = await readSecret(1)
    expect(storedCosigner.extendedPublicKey).toBeUndefined()
    expect(storedCosigner.locked).toBeDefined()

    const opened = await unlockAccountSecrets(account(2), PASSWORD)
    expect(opened?.[1]).toStrictEqual({ extendedPublicKey: 'xpub-cosigner' })
  })

  it('refuses an account with no keys to protect', async () => {
    await expect(
      setAccountPassword({ id: ACCOUNT_ID, keys: [] }, PASSWORD)
    ).rejects.toThrow('no keys')
  })

  it('refuses to seal an account twice', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD)

    await expect(setAccountPassword(account(), OTHER_PASSWORD)).rejects.toThrow(
      'already password protected'
    )
  })

  it('changes the password', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD)

    const changed = await changeAccountPassword(
      account(),
      PASSWORD,
      OTHER_PASSWORD
    )
    expect(changed).not.toBeNull()

    await expect(verifyAccountPassword(account(), PASSWORD)).resolves.toBe(
      false
    )
    const opened = await unlockAccountSecrets(account(), OTHER_PASSWORD)
    expect(opened?.[0].mnemonic).toBe(MNEMONIC)
  })

  it('keeps the old password when the current one is wrong', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD)

    await expect(
      changeAccountPassword(account(), 'Wrong-Pass1', OTHER_PASSWORD)
    ).resolves.toBeNull()
    await expect(verifyAccountPassword(account(), PASSWORD)).resolves.toBe(true)
  })

  it('removes the password and restores the original secret', async () => {
    await storeSecret(0, { fingerprint: 'f00dbabe', mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD)

    const removed = await removeAccountPassword(account(), PASSWORD)
    expect(removed).not.toBeNull()

    await expect(readSecret(0)).resolves.toStrictEqual({
      fingerprint: 'f00dbabe',
      mnemonic: MNEMONIC
    })
    await expect(isAccountPasswordProtected(account())).resolves.toBe(false)
  })

  async function crashDuringPasswordChange(keyCount: number) {
    const next = JSON.stringify({ extendedPublicKey: 'after-crash' })
    const iv = randomIv()
    const journal = await aesEncrypt(
      JSON.stringify({ next: Array.from({ length: keyCount }, () => next) }),
      PIN,
      iv
    )
    await storeAccountPasswordJournal(ACCOUNT_ID, journal, iv)
  }

  it('does not apply an old change to an account restored after its deletion', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await crashDuringPasswordChange(1)
    await deleteAllKeySecrets(ACCOUNT_ID, 1)
    await storeSecret(0, { mnemonic: MNEMONIC })

    await applyPendingAccountPasswordChange(account(), PIN)

    await expect(readSecret(0)).resolves.toStrictEqual({ mnemonic: MNEMONIC })
  })

  it('finishes a change cut short by a crash before reading', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await storeSecret(1, { mnemonic: MNEMONIC })
    await crashDuringPasswordChange(2)

    await applyPendingAccountPasswordChange(account(2), PIN)

    await expect(readSecret(0)).resolves.toStrictEqual({
      extendedPublicKey: 'after-crash'
    })
    await expect(readSecret(1)).resolves.toStrictEqual({
      extendedPublicKey: 'after-crash'
    })
  })

  it('survives a PIN change without the password even when locked as a stub', async () => {
    const newPin = 'b'.repeat(64)
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD)

    await rekeyPinSecrets(
      PIN,
      newPin,
      listPinSecretSlots(
        [{ id: ACCOUNT_ID, keys: [], passwordProtected: true }],
        []
      )
    )
    jest.mocked(getPin).mockResolvedValue(newPin)

    const opened = await unlockAccountSecrets(
      { id: ACCOUNT_ID, keys: [] },
      PASSWORD
    )
    expect(opened?.[0].mnemonic).toBe(MNEMONIC)
  })

  it('keeps the journal encrypted under the PIN', async () => {
    await storeSecret(0, { mnemonic: MNEMONIC })
    await setAccountPassword(account(), PASSWORD)
    await removeAccountPassword(account(), PASSWORD)

    const leftovers = Object.values(secureStore).join('')
    expect(leftovers).not.toContain('abandon')
  })
})
