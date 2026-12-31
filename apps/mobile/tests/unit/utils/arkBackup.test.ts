import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { ArkAccount } from '@/types/models/Ark'
import {
  collectArkBackup,
  deleteLeftoverArkDatadirs,
  prepareArkMnemonics,
  releaseArkWalletsForRestore,
  restoreArkLabelsFromBackup,
  restoreArkStoreFromBackup
} from '@/utils/arkBackup'

jest.mock<typeof import('@/api/ark')>('@/api/ark', () => ({
  releaseArkWallet: jest.fn()
}))

jest.mock<typeof import('@/lib/queryClient')>('@/lib/queryClient', () => ({
  queryClient: { removeQueries: jest.fn() }
}))

jest.mock<typeof import('@/utils/arkAddress')>('@/utils/arkAddress', () => ({
  clearArkDerivedAddresses: jest.fn()
}))

jest.mock<typeof import('@/db/mutations/arkLabels')>(
  '@/db/mutations/arkLabels',
  () => ({
    deleteArkLabelsByAccount: jest.fn(),
    setArkLabel: jest.fn()
  })
)

jest.mock<typeof import('@/db/queries/arkLabels')>(
  '@/db/queries/arkLabels',
  () => ({
    getArkLabelsByAccount: jest.fn()
  })
)

jest.mock<typeof import('@/storage/arkDatadir')>(
  '@/storage/arkDatadir',
  () => ({
    deleteArkDatadir: jest.fn()
  })
)

jest.mock<typeof import('@/storage/encrypted')>('@/storage/encrypted', () => ({
  getArkMnemonic: jest.fn()
}))

jest.mock<typeof import('@/store/ark')>('@/store/ark', () => ({
  useArkStore: { getState: jest.fn() }
}))

const ACCOUNT: ArkAccount = {
  bitcoinAccountId: 'btc-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  id: 'ark-1',
  name: 'Ark',
  network: 'signet',
  serverId: 'second'
}

const LABEL = {
  label: 'coffee',
  ref: 'movement:7',
  type: 'tx' as const
}

describe('prepareArkMnemonics', () => {
  it('returns an empty list when mnemonics are missing', () => {
    expect(prepareArkMnemonics(undefined)).toStrictEqual([])
  })

  it('drops null and empty mnemonics', () => {
    expect(
      prepareArkMnemonics({
        'ark-1': 'word word',
        'ark-2': null,
        'ark-3': ''
      })
    ).toStrictEqual([{ accountId: 'ark-1', mnemonic: 'word word' }])
  })
})

describe('collectArkBackup', () => {
  const addAccount = jest.fn()
  const clearAllData = jest.fn()
  const updateBalance = jest.fn()
  const updateStats = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    const { useArkStore } = jest.requireMock('@/store/ark') as {
      useArkStore: { getState: jest.Mock }
    }
    useArkStore.getState.mockReturnValue({
      accounts: [ACCOUNT],
      addAccount,
      autoBoardDisabledIds: ['ark-1'],
      balances: {
        'ark-1': {
          claimableLightningReceiveSats: 0,
          pendingBoardSats: 0,
          pendingExitSats: 0,
          pendingInRoundSats: 0,
          pendingLightningSendSats: 0,
          spendableSats: 100
        }
      },
      boardFundingTxids: ['txid-board'],
      clearAllData,
      stats: {
        'ark-1': {
          numberOfAddresses: 1,
          numberOfRefreshes: 0,
          numberOfTransactions: 2,
          numberOfVtxos: 3
        }
      },
      updateBalance,
      updateStats
    })
    const { getArkLabelsByAccount } = jest.requireMock(
      '@/db/queries/arkLabels'
    ) as { getArkLabelsByAccount: jest.Mock }
    getArkLabelsByAccount.mockReturnValue({ 'movement:7': LABEL })
  })

  it('includes mnemonics, labels, and store cache without datadirs', async () => {
    const { getArkMnemonic } = jest.requireMock('@/storage/encrypted') as {
      getArkMnemonic: jest.Mock
    }
    getArkMnemonic.mockResolvedValue('seed words here')

    const backup = await collectArkBackup()

    expect(backup.accounts).toStrictEqual([ACCOUNT])
    expect(backup.mnemonics).toStrictEqual({ 'ark-1': 'seed words here' })
    expect(backup.labels).toStrictEqual({
      'ark-1': { 'movement:7': LABEL }
    })
    expect(backup.balances?.['ark-1']?.spendableSats).toBe(100)
    expect(backup.stats?.['ark-1']?.numberOfVtxos).toBe(3)
    expect(backup.boardFundingTxids).toStrictEqual(['txid-board'])
    expect(backup.autoBoardDisabledIds).toStrictEqual(['ark-1'])
    expect(backup.datadirs).toBeUndefined()
  })

  it('keeps null mnemonics', async () => {
    const { getArkMnemonic } = jest.requireMock('@/storage/encrypted') as {
      getArkMnemonic: jest.Mock
    }
    getArkMnemonic.mockResolvedValue(null)

    const backup = await collectArkBackup()

    expect(backup.mnemonics).toStrictEqual({ 'ark-1': null })
    expect(backup.datadirs).toBeUndefined()
  })
})

describe('restoreArkStoreFromBackup', () => {
  const addAccount = jest.fn()
  const addBoardFundingTxid = jest.fn()
  const clearAllData = jest.fn()
  const dismissRecoveryIssue = jest.fn()
  const setAutoBoardEnabled = jest.fn()
  const setRecoveryIssue = jest.fn()
  const updateBalance = jest.fn()
  const updateStats = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    const { useArkStore } = jest.requireMock('@/store/ark') as {
      useArkStore: { getState: jest.Mock }
    }
    useArkStore.getState.mockReturnValue({
      addAccount,
      addBoardFundingTxid,
      clearAllData,
      dismissRecoveryIssue,
      recoveryNotices: {
        'ark-1': { isDismissed: false, issue: 'incomplete' },
        'ark-2': { isDismissed: true, issue: 'failed' },
        'ark-gone': { isDismissed: false, issue: 'failed' }
      },
      setAutoBoardEnabled,
      setRecoveryIssue,
      updateBalance,
      updateStats
    })
  })

  it('clears and restores accounts, balances, and stats', () => {
    const balance = {
      claimableLightningReceiveSats: 0,
      pendingBoardSats: 0,
      pendingExitSats: 0,
      pendingInRoundSats: 0,
      pendingLightningSendSats: 0,
      spendableSats: 50
    }
    const stats = {
      numberOfAddresses: 1,
      numberOfRefreshes: 0,
      numberOfTransactions: 0,
      numberOfVtxos: 1
    }
    restoreArkStoreFromBackup({
      accounts: [ACCOUNT],
      balances: { 'ark-1': balance },
      stats: { 'ark-1': stats }
    })
    expect(clearAllData).toHaveBeenCalledTimes(1)
    expect(addAccount).toHaveBeenCalledWith(ACCOUNT)
    expect(updateBalance).toHaveBeenCalledWith('ark-1', balance)
    expect(updateStats).toHaveBeenCalledWith('ark-1', stats)
  })

  it('keeps the recovery issues of wallets that stay on the device', () => {
    restoreArkStoreFromBackup({
      accounts: [ACCOUNT, { ...ACCOUNT, id: 'ark-2' }]
    })
    expect(setRecoveryIssue.mock.calls).toStrictEqual([
      ['ark-1', 'incomplete'],
      ['ark-2', 'failed']
    ])
    expect(dismissRecoveryIssue.mock.calls).toStrictEqual([['ark-2']])
  })

  it('restores the board funding guards and auto-board preferences', () => {
    restoreArkStoreFromBackup({
      accounts: [ACCOUNT],
      autoBoardDisabledIds: ['ark-1'],
      boardFundingTxids: ['txid-board']
    })
    expect(addBoardFundingTxid).toHaveBeenCalledWith('txid-board')
    expect(setAutoBoardEnabled).toHaveBeenCalledWith('ark-1', false)
  })

  it('drops transaction drafts that could pay a board address', () => {
    const builder = useTransactionBuilderStore.getState()
    builder.setAccountId('btc-1')
    builder.addOutput({ amount: 10_000, label: '', to: 'tb1qboard' })
    expect(useTransactionBuilderStore.getState().drafts).toHaveProperty('btc-1')
    restoreArkStoreFromBackup({ accounts: [ACCOUNT] })
    expect(useTransactionBuilderStore.getState().drafts).toStrictEqual({})
    expect(useTransactionBuilderStore.getState().outputs).toStrictEqual([])
  })

  it('clears the store when ark data is missing (old backup without ark)', () => {
    restoreArkStoreFromBackup(undefined)
    expect(clearAllData).toHaveBeenCalledTimes(1)
    expect(addAccount).not.toHaveBeenCalled()
  })
})

describe('restoreArkLabelsFromBackup', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('deletes leftover and restored labels then writes restored labels', () => {
    const { deleteArkLabelsByAccount, setArkLabel } = jest.requireMock(
      '@/db/mutations/arkLabels'
    ) as {
      deleteArkLabelsByAccount: jest.Mock
      setArkLabel: jest.Mock
    }

    restoreArkLabelsFromBackup(
      { 'ark-1': { 'movement:7': LABEL } },
      ['old-ark'],
      ['ark-1']
    )

    expect(deleteArkLabelsByAccount).toHaveBeenCalledWith('old-ark')
    expect(deleteArkLabelsByAccount).toHaveBeenCalledWith('ark-1')
    expect(setArkLabel).toHaveBeenCalledWith(
      'ark-1',
      'movement:7',
      'tx',
      'coffee'
    )
  })

  it('does not require labels on a mnemonic-only payload', () => {
    const { setArkLabel } = jest.requireMock('@/db/mutations/arkLabels') as {
      setArkLabel: jest.Mock
    }
    restoreArkLabelsFromBackup(undefined, [], ['ark-1'])
    expect(setArkLabel).not.toHaveBeenCalled()
  })
})

describe('deleteLeftoverArkDatadirs', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('deletes datadirs of accounts that are not in the backup', async () => {
    const { deleteArkDatadir } = jest.requireMock('@/storage/arkDatadir') as {
      deleteArkDatadir: jest.Mock
    }
    deleteArkDatadir.mockResolvedValue(undefined)

    await deleteLeftoverArkDatadirs(['old-ark', 'older-ark'])

    expect(deleteArkDatadir.mock.calls).toStrictEqual([
      ['old-ark'],
      ['older-ark']
    ])
  })

  it('keeps going when a datadir cannot be deleted', async () => {
    const { deleteArkDatadir } = jest.requireMock('@/storage/arkDatadir') as {
      deleteArkDatadir: jest.Mock
    }
    deleteArkDatadir.mockRejectedValueOnce(new Error('busy'))

    await expect(
      deleteLeftoverArkDatadirs(['old-ark'])
    ).resolves.toBeUndefined()
  })
})

describe('releaseArkWalletsForRestore', () => {
  it('releases open wallets and drops ark queries for each account', () => {
    const { releaseArkWallet } = jest.requireMock('@/api/ark') as {
      releaseArkWallet: jest.Mock
    }
    const { queryClient } = jest.requireMock('@/lib/queryClient') as {
      queryClient: { removeQueries: jest.Mock }
    }
    const { clearArkDerivedAddresses } = jest.requireMock(
      '@/utils/arkAddress'
    ) as { clearArkDerivedAddresses: jest.Mock }

    releaseArkWalletsForRestore([
      { id: 'ark-1', serverId: 'second' },
      { id: 'old-ark', serverId: 'second' }
    ])

    expect(releaseArkWallet).toHaveBeenCalledWith('second', 'ark-1')
    expect(releaseArkWallet).toHaveBeenCalledWith('second', 'old-ark')
    expect(clearArkDerivedAddresses).toHaveBeenCalledWith('ark-1')
    expect(clearArkDerivedAddresses).toHaveBeenCalledWith('old-ark')
    expect(queryClient.removeQueries).toHaveBeenCalledTimes(2)
  })
})
