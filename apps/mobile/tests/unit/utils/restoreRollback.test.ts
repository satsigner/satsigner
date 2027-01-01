import { writeLockedAccount } from '@/db/mutations/accounts'
import { getAccountLockedData } from '@/db/queries/accounts'
import {
  deleteArkMnemonic,
  deleteEcashMnemonic,
  deleteKeySecret,
  deleteNostrAccountSecret,
  deleteNostrIdentitySecret,
  getAccountPasswordJournal,
  getArkMnemonic,
  getEcashMnemonic,
  getKeySecret,
  getNostrAccountSecret,
  getNostrIdentitySecret,
  storeAccountPasswordJournal,
  storeArkMnemonic,
  storeEcashMnemonic,
  storeKeySecret,
  storeNostrAccountSecret,
  storeNostrIdentitySecret
} from '@/storage/encrypted'
import { useAccountsStore } from '@/store/accounts'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import type { Account } from '@/types/models/Account'
import {
  rollbackPersistedState,
  snapshotPersistedState
} from '@/utils/restoreRollback'

jest.mock<typeof import('@/storage/encrypted')>('@/storage/encrypted', () => ({
  deleteArkMnemonic: jest.fn().mockResolvedValue(undefined),
  deleteEcashMnemonic: jest.fn().mockResolvedValue(undefined),
  deleteKeySecret: jest.fn().mockResolvedValue(undefined),
  deleteNostrAccountSecret: jest.fn().mockResolvedValue(undefined),
  deleteNostrIdentitySecret: jest.fn().mockResolvedValue(undefined),
  getAccountPasswordJournal: jest.fn().mockResolvedValue(null),
  getArkMnemonic: jest.fn(),
  getEcashMnemonic: jest.fn(),
  getKeySecret: jest.fn(),
  getNostrAccountSecret: jest.fn().mockResolvedValue(null),
  getNostrIdentitySecret: jest.fn().mockResolvedValue(null),
  storeAccountPasswordJournal: jest.fn().mockResolvedValue(undefined),
  storeArkMnemonic: jest.fn().mockResolvedValue(undefined),
  storeEcashMnemonic: jest.fn().mockResolvedValue(undefined),
  storeKeySecret: jest.fn().mockResolvedValue(undefined),
  storeNostrAccountSecret: jest.fn().mockResolvedValue(undefined),
  storeNostrIdentitySecret: jest.fn().mockResolvedValue(undefined)
}))

jest.mock<typeof import('@/db/mutations/accounts')>(
  '@/db/mutations/accounts',
  () => ({ writeLockedAccount: jest.fn() })
)

jest.mock<typeof import('@/db/queries/accounts')>(
  '@/db/queries/accounts',
  () => ({ getAccountLockedData: jest.fn() })
)

jest.mock<typeof import('@/store/accounts')>('@/store/accounts', () => ({
  useAccountsStore: { getState: jest.fn() }
}))

jest.mock<typeof import('@/store/nostrIdentity')>(
  '@/store/nostrIdentity',
  () => ({
    useNostrIdentityStore: { getState: jest.fn() }
  })
)

const mockGetState = jest.mocked(useAccountsStore.getState)
const mockIdentityState = jest.mocked(useNostrIdentityStore.getState)
const addAccount = jest.fn()
const deleteAccounts = jest.fn().mockResolvedValue(undefined)

function account(id: string, keyCount: number): Account {
  return {
    id,
    keys: Array.from({ length: keyCount }, (_, index) => ({ index }))
  } as unknown as Account
}

describe('restoreRollback', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockIdentityState.mockReturnValue({
      identities: []
    } as unknown as ReturnType<typeof useNostrIdentityStore.getState>)
  })

  it('snapshots accounts, encrypted key secrets and mnemonics as stored', async () => {
    mockGetState.mockReturnValue({
      accounts: [account('acc-1', 2)]
    } as unknown as ReturnType<typeof useAccountsStore.getState>)
    jest
      .mocked(getKeySecret)
      .mockResolvedValueOnce({ iv: 'iv0', secret: 's0' })
      .mockResolvedValueOnce(null)
    jest.mocked(getEcashMnemonic).mockResolvedValueOnce('ecash words')
    jest.mocked(getArkMnemonic).mockResolvedValueOnce(null)

    const snapshot = await snapshotPersistedState({
      arkAccountIds: ['ark-1'],
      ecashAccountIds: ['ecash-1']
    })

    expect(snapshot.keySecrets).toStrictEqual([
      { accountId: 'acc-1', index: 0, iv: 'iv0', secret: 's0' }
    ])
    expect(snapshot.ecashMnemonics).toStrictEqual([
      { accountId: 'ecash-1', mnemonic: 'ecash words' }
    ])
    expect(snapshot.arkMnemonics).toStrictEqual([])
  })

  it('snapshots nostr identity and account secrets as stored', async () => {
    mockGetState.mockReturnValue({
      accounts: [account('acc-1', 0)]
    } as unknown as ReturnType<typeof useAccountsStore.getState>)
    mockIdentityState.mockReturnValue({
      identities: [{ npub: 'npub1old' }, { npub: 'npub1empty' }]
    } as unknown as ReturnType<typeof useNostrIdentityStore.getState>)
    jest
      .mocked(getNostrIdentitySecret)
      .mockResolvedValueOnce({ iv: 'id-iv', secret: 'id-secret' })
      .mockResolvedValueOnce(null)
    jest
      .mocked(getNostrAccountSecret)
      .mockResolvedValueOnce({ iv: 'acc-iv', secret: 'acc-secret' })

    const snapshot = await snapshotPersistedState({
      arkAccountIds: [],
      ecashAccountIds: []
    })

    expect(snapshot.nostrIdentitySecrets).toStrictEqual([
      { iv: 'id-iv', npub: 'npub1old', secret: 'id-secret' }
    ])
    expect(snapshot.nostrAccountSecrets).toStrictEqual([
      { accountId: 'acc-1', iv: 'acc-iv', secret: 'acc-secret' }
    ])
  })

  it('puts the previous accounts and secrets back and drops restored ones', async () => {
    mockGetState.mockReturnValue({
      addAccount,
      deleteAccounts
    } as unknown as ReturnType<typeof useAccountsStore.getState>)
    const previous = account('old-account', 1)

    await rollbackPersistedState(
      {
        accounts: [previous],
        arkMnemonics: [{ accountId: 'old-ark', mnemonic: 'ark words' }],
        ecashMnemonics: [{ accountId: 'shared-ecash', mnemonic: 'old words' }],
        keySecrets: [
          { accountId: 'old-account', index: 0, iv: 'iv', secret: 'secret' }
        ],
        lockedData: [],
        nostrAccountSecrets: [],
        nostrIdentitySecrets: [],
        passwordJournals: []
      },
      {
        arkAccountIds: ['new-ark'],
        ecashAccountIds: ['shared-ecash'],
        nostrIdentityNpubs: []
      }
    )

    expect(deleteAccounts).toHaveBeenCalledTimes(1)
    expect(addAccount).toHaveBeenCalledWith(previous)
    expect(storeKeySecret).toHaveBeenCalledWith(
      'old-account',
      0,
      'secret',
      'iv'
    )
    expect(storeEcashMnemonic).toHaveBeenCalledWith('shared-ecash', 'old words')
    expect(storeArkMnemonic).toHaveBeenCalledWith('old-ark', 'ark words')
    expect(deleteArkMnemonic).toHaveBeenCalledWith('new-ark')
    expect(deleteEcashMnemonic).not.toHaveBeenCalled()
  })

  it('rewrites nostr secrets from the snapshot and drops restored identities', async () => {
    mockGetState.mockReturnValue({
      addAccount,
      deleteAccounts
    } as unknown as ReturnType<typeof useAccountsStore.getState>)

    await rollbackPersistedState(
      {
        accounts: [account('old-account', 0)],
        arkMnemonics: [],
        ecashMnemonics: [],
        keySecrets: [],
        lockedData: [],
        nostrAccountSecrets: [
          { accountId: 'old-account', iv: 'acc-iv', secret: 'acc-secret' }
        ],
        nostrIdentitySecrets: [
          { iv: 'id-iv', npub: 'npub1shared', secret: 'id-secret' }
        ],
        passwordJournals: []
      },
      {
        arkAccountIds: [],
        ecashAccountIds: [],
        nostrIdentityNpubs: ['npub1shared', 'npub1backup']
      }
    )

    expect(storeNostrIdentitySecret).toHaveBeenCalledWith(
      'npub1shared',
      'id-secret',
      'id-iv'
    )
    expect(storeNostrAccountSecret).toHaveBeenCalledWith(
      'old-account',
      'acc-secret',
      'acc-iv'
    )
    expect(deleteNostrIdentitySecret).toHaveBeenCalledTimes(1)
    expect(deleteNostrIdentitySecret).toHaveBeenCalledWith('npub1backup')
  })

  it('deletes restored bitcoin key and nostr account secrets absent from the snapshot', async () => {
    mockGetState.mockReturnValue({
      addAccount,
      deleteAccounts
    } as unknown as ReturnType<typeof useAccountsStore.getState>)

    await rollbackPersistedState(
      {
        accounts: [account('old-account', 1)],
        arkMnemonics: [],
        ecashMnemonics: [],
        keySecrets: [
          { accountId: 'old-account', index: 0, iv: 'iv', secret: 'secret' }
        ],
        lockedData: [],
        nostrAccountSecrets: [],
        nostrIdentitySecrets: [],
        passwordJournals: []
      },
      {
        arkAccountIds: [],
        ecashAccountIds: [],
        nostrIdentityNpubs: [],
        restoredAccounts: [
          { id: 'old-account', keyIndexes: [0, 1] },
          { id: 'new-account', keyIndexes: [0] }
        ]
      }
    )

    expect(deleteKeySecret).toHaveBeenCalledWith('old-account', 1)
    expect(deleteKeySecret).toHaveBeenCalledWith('new-account', 0)
    expect(deleteKeySecret).not.toHaveBeenCalledWith('old-account', 0)
    expect(deleteNostrAccountSecret).toHaveBeenCalledWith('old-account')
    expect(deleteNostrAccountSecret).toHaveBeenCalledWith('new-account')
  })

  it('keeps a password change that a crash cut short', async () => {
    mockGetState.mockReturnValue({
      accounts: [account('acc-1', 0), account('acc-2', 0)],
      addAccount,
      deleteAccounts
    } as unknown as ReturnType<typeof useAccountsStore.getState>)
    jest
      .mocked(getAccountPasswordJournal)
      .mockResolvedValueOnce({ iv: 'journal-iv', secret: 'journal' })
      .mockResolvedValueOnce(null)

    const snapshot = await snapshotPersistedState({
      arkAccountIds: [],
      ecashAccountIds: []
    })
    await rollbackPersistedState(snapshot, {
      arkAccountIds: [],
      ecashAccountIds: [],
      nostrIdentityNpubs: []
    })

    expect(jest.mocked(storeAccountPasswordJournal).mock.calls).toStrictEqual([
      ['acc-1', 'journal', 'journal-iv']
    ])
    // Deleting the accounts deletes their journals too.
    const [deletedAt] = deleteAccounts.mock.invocationCallOrder
    const [storedAt] = jest.mocked(storeAccountPasswordJournal).mock
      .invocationCallOrder
    expect(deletedAt).toBeLessThan(storedAt)
  })

  it('keeps a locked account, its sealed data and every key slot', async () => {
    const locked = {
      id: 'locked',
      keys: [],
      name: 'Vault',
      passwordProtected: true
    } as unknown as Account
    const envelope = {
      cipher: 'c',
      iv: 'i',
      kdf: 'k',
      salt: 's',
      tag: 't',
      v: 1
    }
    mockGetState.mockReturnValue({
      accounts: [locked],
      addAccount,
      deleteAccounts
    } as unknown as ReturnType<typeof useAccountsStore.getState>)
    jest
      .mocked(getKeySecret)
      .mockResolvedValueOnce({ iv: 'iv0', secret: 'sealed0' })
      .mockResolvedValueOnce({ iv: 'iv1', secret: 'sealed1' })
    jest.mocked(getAccountLockedData).mockReturnValue(envelope)

    const snapshot = await snapshotPersistedState({
      arkAccountIds: [],
      ecashAccountIds: []
    })
    await rollbackPersistedState(snapshot, {
      arkAccountIds: [],
      ecashAccountIds: [],
      nostrIdentityNpubs: []
    })

    expect(storeKeySecret).toHaveBeenCalledWith('locked', 0, 'sealed0', 'iv0')
    expect(storeKeySecret).toHaveBeenCalledWith('locked', 1, 'sealed1', 'iv1')
    expect(addAccount).toHaveBeenCalledWith(locked)
    expect(writeLockedAccount).toHaveBeenCalledWith(
      locked,
      JSON.stringify(envelope)
    )
  })
})
