import { AUTH_MODE_KEY } from '@/config/auth'
import { getItem, getKeySecret } from '@/storage/encrypted'
import { useAccountsStore } from '@/store/accounts'
import {
  commitPinMaterial,
  getCommittedPinDigest,
  migratePinKdfIfNeeded,
  preparePinMaterial,
  recoverWorkingPinDigest
} from '@/utils/pinKdf'
import {
  applyPendingPinRekey,
  clearPinRekeyJournal,
  clearPinRekeyJournalFor,
  hasPendingPinRekey
} from '@/utils/pinRekey'
import { setSessionPinDigest } from '@/utils/pinSession'
import {
  finalizePinAuthSuccess,
  getFirstEncryptedKeyProbe,
  promoteDuressPin
} from '@/utils/pinUnlock'

jest.mock<typeof import('@/storage/encrypted')>('@/storage/encrypted', () => ({
  getItem: jest.fn(),
  getKeySecret: jest.fn()
}))

jest.mock<typeof import('@/store/accounts')>('@/store/accounts', () => ({
  useAccountsStore: {
    getState: jest.fn()
  }
}))

jest.mock<typeof import('@/utils/pinKdf')>('@/utils/pinKdf', () => ({
  commitPinMaterial: jest.fn(),
  getCommittedPinDigest: jest.fn(),
  migratePinKdfIfNeeded: jest.fn(),
  preparePinMaterial: jest.fn(),
  recoverWorkingPinDigest: jest.fn()
}))

jest.mock<typeof import('@/utils/pinRekey')>('@/utils/pinRekey', () => ({
  applyPendingPinRekey: jest.fn(),
  clearPinRekeyJournal: jest.fn(),
  clearPinRekeyJournalFor: jest.fn(),
  hasPendingPinRekey: jest.fn()
}))

jest.mock<typeof import('@/utils/reEncryptPinSecrets')>(
  '@/utils/reEncryptPinSecrets',
  () => ({
    reEncryptPinBoundSecrets: jest.fn()
  })
)

jest.mock<typeof import('@/utils/pinSession')>('@/utils/pinSession', () => ({
  setSessionPinDigest: jest.fn()
}))

describe('getFirstEncryptedKeyProbe', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('returns the first stored key secret', async () => {
    jest.mocked(useAccountsStore.getState).mockReturnValue({
      accounts: [{ id: 'acc-1', keys: [{}, {}] }]
    })
    jest
      .mocked(getKeySecret)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ iv: 'iv', secret: 'ciphertext' })

    await expect(getFirstEncryptedKeyProbe()).resolves.toStrictEqual({
      iv: 'iv',
      secret: 'ciphertext'
    })
  })

  it('returns null when no encrypted keys exist', async () => {
    jest.mocked(useAccountsStore.getState).mockReturnValue({ accounts: [] })
    await expect(getFirstEncryptedKeyProbe()).resolves.toBeNull()
  })
})

describe('finalizePinAuthSuccess', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(useAccountsStore.getState).mockReturnValue({ accounts: [] })
    jest.mocked(migratePinKdfIfNeeded).mockResolvedValue(null)
    jest.mocked(recoverWorkingPinDigest).mockResolvedValue('digest')
    jest.mocked(applyPendingPinRekey).mockResolvedValue(undefined)
    jest.mocked(clearPinRekeyJournal).mockResolvedValue(undefined)
    jest.mocked(clearPinRekeyJournalFor).mockResolvedValue(undefined)
    jest.mocked(hasPendingPinRekey).mockResolvedValue(false)
    jest.mocked(getCommittedPinDigest).mockResolvedValue('committed')
  })

  it('rejects when onSuccess rejects', async () => {
    const onSuccess = jest.fn().mockRejectedValue(new Error('unlock failed'))

    await expect(
      finalizePinAuthSuccess('1234', 'salt', 'stored', onSuccess)
    ).rejects.toThrow('unlock failed')
    expect(recoverWorkingPinDigest).toHaveBeenCalledWith(
      '1234',
      'salt',
      'stored',
      null
    )
    expect(setSessionPinDigest).toHaveBeenCalledWith('digest')
  })

  it('upgrades the stored KDF and binds the upgraded digest directly', async () => {
    jest.mocked(migratePinKdfIfNeeded).mockResolvedValue('upgraded')
    const onSuccess = jest.fn().mockResolvedValue(undefined)

    await finalizePinAuthSuccess('1234', 'salt', 'stored', onSuccess)

    expect(migratePinKdfIfNeeded).toHaveBeenCalledWith(
      '1234',
      'salt',
      'stored',
      expect.any(Function)
    )
    expect(recoverWorkingPinDigest).not.toHaveBeenCalled()
    expect(setSessionPinDigest).toHaveBeenCalledWith('upgraded')
    expect(clearPinRekeyJournalFor).toHaveBeenCalledWith('upgraded')
  })

  it('binds the upgraded digest even when clearing its re-key journal fails', async () => {
    jest.mocked(migratePinKdfIfNeeded).mockResolvedValue('upgraded')
    jest
      .mocked(clearPinRekeyJournalFor)
      .mockRejectedValue(new Error('keychain locked'))

    await finalizePinAuthSuccess('1234', 'salt', 'stored', jest.fn())

    expect(setSessionPinDigest).toHaveBeenCalledWith('upgraded')
  })

  it('leaves the re-key journal alone when no upgrade ran', async () => {
    await finalizePinAuthSuccess('1234', 'salt', 'stored', jest.fn())

    expect(clearPinRekeyJournalFor).not.toHaveBeenCalled()
  })

  it('binds the keychain digest without probing while a re-key journal is still pending', async () => {
    jest.mocked(hasPendingPinRekey).mockResolvedValue(true)
    const onSuccess = jest.fn().mockResolvedValue(undefined)

    await finalizePinAuthSuccess('1234', 'salt', 'stored', onSuccess)

    expect(recoverWorkingPinDigest).not.toHaveBeenCalled()
    expect(setSessionPinDigest).toHaveBeenCalledWith('committed')
    expect(onSuccess).toHaveBeenCalledWith()
  })

  it('treats an unreadable re-key journal as pending', async () => {
    jest
      .mocked(hasPendingPinRekey)
      .mockRejectedValue(new Error('keychain locked'))

    await finalizePinAuthSuccess('1234', 'salt', 'stored', jest.fn())

    expect(recoverWorkingPinDigest).not.toHaveBeenCalled()
    expect(setSessionPinDigest).toHaveBeenCalledWith('committed')
  })

  it('fails the unlock instead of binding a digest recovery could not save', async () => {
    jest
      .mocked(recoverWorkingPinDigest)
      .mockRejectedValue(new Error('keychain write failed'))
    const onSuccess = jest.fn()

    await expect(
      finalizePinAuthSuccess('1234', 'salt', 'stored', onSuccess)
    ).rejects.toThrow('keychain write failed')

    expect(setSessionPinDigest).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
  })

  it('reconciles pending re-key and stays unlocked when the KDF upgrade throws', async () => {
    jest
      .mocked(migratePinKdfIfNeeded)
      .mockRejectedValue(new Error('migration failed'))
    const onSuccess = jest.fn().mockResolvedValue(undefined)

    await finalizePinAuthSuccess('1234', 'salt', 'stored', onSuccess)

    expect(applyPendingPinRekey).toHaveBeenCalledTimes(1)
    expect(recoverWorkingPinDigest).toHaveBeenCalledWith(
      '1234',
      'salt',
      'stored',
      null
    )
    expect(onSuccess).toHaveBeenCalledWith()
  })
})

describe('promoteDuressPin', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(getItem).mockResolvedValue(null)
  })

  it('stores the duress PIN as the main PIN and binds the session to it', async () => {
    const material = {
      authMode: 'pin' as const,
      digest: 'duress-digest',
      kdf: { iterations: 1, name: 'pbkdf2' },
      length: 4,
      salt: 'salt'
    }
    jest.mocked(preparePinMaterial).mockResolvedValue(material)

    await promoteDuressPin('9999')

    expect(preparePinMaterial).toHaveBeenCalledWith('9999', 'pin')
    expect(commitPinMaterial).toHaveBeenCalledWith(material)
    expect(setSessionPinDigest).toHaveBeenCalledWith('duress-digest')
  })

  it('keeps the stored password mode for a promoted duress password', async () => {
    jest
      .mocked(getItem)
      .mockImplementation((key) =>
        Promise.resolve(key === AUTH_MODE_KEY ? 'password' : null)
      )
    const material = {
      authMode: 'password' as const,
      digest: 'duress-digest',
      kdf: { iterations: 1, name: 'pbkdf2' },
      length: undefined,
      salt: 'salt'
    }
    jest.mocked(preparePinMaterial).mockResolvedValue(material)

    await promoteDuressPin('duress-password')

    expect(preparePinMaterial).toHaveBeenCalledWith(
      'duress-password',
      'password'
    )
    expect(commitPinMaterial).toHaveBeenCalledWith(material)
  })
})
