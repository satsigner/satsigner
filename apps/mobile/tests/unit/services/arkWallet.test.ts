import * as arkApi from '@/api/ark'
import { ARK_WALLET_LOCKED, ARK_WALLET_QUERY_KEY } from '@/constants/ark'
import { queryClient } from '@/lib/queryClient'
import { t } from '@/locales'
import {
  forgetArkNotificationSubscription,
  hasArkNotificationSubscription,
  isArkNotificationSubscriptionPending,
  setArkNotificationSubscription,
  setArkNotificationSubscriptionPending
} from '@/services/arkNotificationSubscriptions'
import {
  assertArkSeedUnused,
  checkArkRecovery,
  createArkWalletWhileUnlocked,
  ensureArkWalletOpen,
  releaseAllArkWalletsAndSubscriptions
} from '@/services/arkWallet'
import * as arkDatadir from '@/storage/arkDatadir'
import * as encrypted from '@/storage/encrypted'
import { useArkStore } from '@/store/ark'
import { useAuthStore } from '@/store/auth'
import type { ArkAccount, ArkWalletArgs } from '@/types/models/Ark'

const ARK_ACCOUNT: ArkAccount = {
  bitcoinAccountId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  id: 'ark-1',
  name: 'Ark',
  network: 'signet',
  serverId: 'second'
}
const DATADIR = '/tmp/ark-1'
const MNEMONIC = 'test test test test test test test test test test test junk'
const WALLET_ARGS: ArkWalletArgs = {
  accountId: ARK_ACCOUNT.id,
  datadir: DATADIR,
  mnemonic: MNEMONIC,
  server: {
    arkUrl: 'https://ark.test',
    esploraUrl: 'https://esplora.test',
    id: 'second',
    name: 'Second',
    network: 'signet'
  }
}

function lockApp() {
  useAuthStore.setState({ lockTriggered: true })
}

describe('ensureArkWalletOpen', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    useArkStore.getState().clearAllData()
    useArkStore.getState().addAccount(ARK_ACCOUNT)
    useAuthStore.setState({
      lockTriggered: false,
      requiresAuth: true,
      skipPin: false
    })
    jest.spyOn(arkDatadir, 'ensureArkDatadir').mockResolvedValue(DATADIR)
  })

  it('opens the wallet while the app is unlocked', async () => {
    jest.spyOn(encrypted, 'getArkMnemonic').mockResolvedValue(MNEMONIC)
    const open = jest.spyOn(arkApi, 'openArkWallet').mockResolvedValue()

    await expect(ensureArkWalletOpen(ARK_ACCOUNT.id)).resolves.toBe(true)

    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: ARK_ACCOUNT.id,
        datadir: DATADIR,
        mnemonic: MNEMONIC
      })
    )
  })

  it('saves a recovery issue the wallet reports', async () => {
    jest.spyOn(encrypted, 'getArkMnemonic').mockResolvedValue(MNEMONIC)
    jest.spyOn(arkApi, 'openArkWallet').mockImplementation((args) => {
      args.onRecoveryIssue?.('incomplete')
      return Promise.resolve()
    })

    await ensureArkWalletOpen(ARK_ACCOUNT.id)

    expect(useArkStore.getState().recoveryNotices).toStrictEqual({
      [ARK_ACCOUNT.id]: { isDismissed: false, issue: 'incomplete' }
    })
  })

  it('saves no recovery issue for an account deleted while it opened', async () => {
    jest.spyOn(encrypted, 'getArkMnemonic').mockResolvedValue(MNEMONIC)
    jest.spyOn(arkApi, 'openArkWallet').mockImplementation((args) => {
      useArkStore.getState().removeAccount(ARK_ACCOUNT.id)
      args.onRecoveryIssue?.('failed')
      return Promise.resolve()
    })

    await ensureArkWalletOpen(ARK_ACCOUNT.id)

    expect(useArkStore.getState().recoveryNotices).toStrictEqual({})
  })

  it('does not open the wallet when the app locks while it is loading', async () => {
    jest.spyOn(encrypted, 'getArkMnemonic').mockImplementation(() => {
      lockApp()
      return Promise.resolve(MNEMONIC)
    })
    const open = jest.spyOn(arkApi, 'openArkWallet').mockResolvedValue()

    await expect(ensureArkWalletOpen(ARK_ACCOUNT.id)).rejects.toThrow(
      ARK_WALLET_LOCKED
    )

    expect(open).not.toHaveBeenCalled()
  })

  describe('with two wallets on one seed', () => {
    const LATER_ACCOUNT: ArkAccount = {
      ...ARK_ACCOUNT,
      id: 'ark-2',
      name: 'Ark backup'
    }

    beforeEach(() => {
      useArkStore.getState().addAccount(LATER_ACCOUNT)
      jest.spyOn(encrypted, 'getArkMnemonic').mockResolvedValue(MNEMONIC)
    })

    it('keeps the later wallet closed and names the one that runs', async () => {
      const open = jest.spyOn(arkApi, 'openArkWallet').mockResolvedValue()

      await expect(ensureArkWalletOpen(LATER_ACCOUNT.id)).rejects.toThrow(
        t('ark.error.seedInUseBy', { name: ARK_ACCOUNT.name })
      )

      expect(open).not.toHaveBeenCalled()
    })

    it('opens the first wallet in the list', async () => {
      const open = jest.spyOn(arkApi, 'openArkWallet').mockResolvedValue()

      await expect(ensureArkWalletOpen(ARK_ACCOUNT.id)).resolves.toBe(true)

      expect(open).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: ARK_ACCOUNT.id })
      )
    })

    it('reads no other seed for a wallet that is already open', async () => {
      jest.spyOn(arkApi, 'isArkWalletOpen').mockReturnValue(true)
      const readSeed = jest
        .spyOn(encrypted, 'getArkMnemonic')
        .mockResolvedValue(MNEMONIC)
      jest.spyOn(arkApi, 'openArkWallet').mockResolvedValue()

      await expect(ensureArkWalletOpen(LATER_ACCOUNT.id)).resolves.toBe(true)

      expect(readSeed.mock.calls).toStrictEqual([[LATER_ACCOUNT.id]])
    })

    it('opens the later wallet when the earlier seed cannot be read', async () => {
      jest
        .spyOn(encrypted, 'getArkMnemonic')
        .mockImplementation((accountId) =>
          accountId === LATER_ACCOUNT.id
            ? Promise.resolve(MNEMONIC)
            : Promise.reject(new Error('decrypt failed'))
        )
      const open = jest.spyOn(arkApi, 'openArkWallet').mockResolvedValue()

      await expect(ensureArkWalletOpen(LATER_ACCOUNT.id)).resolves.toBe(true)

      expect(open).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: LATER_ACCOUNT.id })
      )
    })

    it('opens the later wallet when the seeds differ', async () => {
      jest
        .spyOn(encrypted, 'getArkMnemonic')
        .mockImplementation((accountId) =>
          Promise.resolve(
            accountId === LATER_ACCOUNT.id ? MNEMONIC : `${MNEMONIC} extra`
          )
        )
      const open = jest.spyOn(arkApi, 'openArkWallet').mockResolvedValue()

      await expect(ensureArkWalletOpen(LATER_ACCOUNT.id)).resolves.toBe(true)

      expect(open).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: LATER_ACCOUNT.id })
      )
    })
  })
})

describe('checkArkRecovery', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    useArkStore.getState().clearAllData()
    useArkStore.getState().addAccount(ARK_ACCOUNT)
  })

  it('saves what a recovery lost once it is over', async () => {
    const fetchState = jest
      .spyOn(arkApi, 'fetchArkRecoveryState')
      .mockResolvedValueOnce({ isPending: true, issue: null })
      .mockResolvedValueOnce({ isPending: false, issue: 'incomplete' })

    await expect(checkArkRecovery(ARK_ACCOUNT.id)).resolves.toBe(true)
    expect(useArkStore.getState().recoveryNotices).toStrictEqual({})

    await expect(checkArkRecovery(ARK_ACCOUNT.id)).resolves.toBe(false)
    expect(useArkStore.getState().recoveryNotices).toStrictEqual({
      [ARK_ACCOUNT.id]: { isDismissed: false, issue: 'incomplete' }
    })
    expect(fetchState).toHaveBeenCalledWith(
      ARK_ACCOUNT.serverId,
      ARK_ACCOUNT.id
    )
  })
})

describe('createArkWalletWhileUnlocked', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    useArkStore.getState().clearAllData()
    useAuthStore.setState({
      lockTriggered: false,
      requiresAuth: true,
      skipPin: false
    })
  })

  it('creates the wallet while the app is unlocked', async () => {
    const create = jest.spyOn(arkApi, 'createArkWallet').mockResolvedValue()

    await createArkWalletWhileUnlocked(WALLET_ARGS)

    expect(create).toHaveBeenCalledWith(expect.objectContaining(WALLET_ARGS))
  })

  it('keeps a recovery issue only when the wallet gets created', async () => {
    const create = jest
      .spyOn(arkApi, 'createArkWallet')
      .mockImplementation((args) => {
        args.onRecoveryIssue?.('failed')
        return Promise.resolve()
      })
    await createArkWalletWhileUnlocked(WALLET_ARGS)
    expect(useArkStore.getState().recoveryNotices).toStrictEqual({
      [ARK_ACCOUNT.id]: { isDismissed: false, issue: 'failed' }
    })

    create.mockImplementation((args) => {
      args.onRecoveryIssue?.('failed')
      return Promise.reject(new Error('released'))
    })
    await expect(createArkWalletWhileUnlocked(WALLET_ARGS)).rejects.toThrow(
      'released'
    )
    expect(useArkStore.getState().recoveryNotices).toStrictEqual({})
  })

  it('does not create the wallet once the app has locked', async () => {
    lockApp()
    const create = jest.spyOn(arkApi, 'createArkWallet').mockResolvedValue()

    await expect(createArkWalletWhileUnlocked(WALLET_ARGS)).rejects.toThrow(
      ARK_WALLET_LOCKED
    )

    expect(create).not.toHaveBeenCalled()
  })
})

describe('assertArkSeedUnused', () => {
  const OTHER_SERVER_ACCOUNT: ArkAccount = {
    ...ARK_ACCOUNT,
    id: 'ark-mainnet',
    name: 'Mainnet Ark',
    network: 'bitcoin'
  }
  const OTHER_SEED =
    'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

  beforeEach(() => {
    jest.restoreAllMocks()
    useArkStore.getState().clearAllData()
    useArkStore.getState().addAccount(ARK_ACCOUNT)
    useArkStore.getState().addAccount(OTHER_SERVER_ACCOUNT)
    jest
      .spyOn(encrypted, 'getArkMnemonic')
      .mockImplementation((accountId) =>
        Promise.resolve(accountId === ARK_ACCOUNT.id ? MNEMONIC : OTHER_SEED)
      )
  })

  it('names the wallet that already uses the seed on the same server', async () => {
    await expect(
      assertArkSeedUnused({
        mnemonic: `  ${MNEMONIC.toUpperCase()} `,
        network: 'signet',
        serverId: 'second'
      })
    ).rejects.toThrow(
      t('ark.account.error.seedInUse', { name: ARK_ACCOUNT.name })
    )
  })

  it('accepts a seed only used on another network or not at all', async () => {
    await expect(
      assertArkSeedUnused({
        mnemonic: OTHER_SEED,
        network: 'signet',
        serverId: 'second'
      })
    ).resolves.toBeUndefined()
    await expect(
      assertArkSeedUnused({
        mnemonic: MNEMONIC,
        network: 'bitcoin',
        serverId: 'second'
      })
    ).resolves.toBeUndefined()
  })

  it('skips wallets whose seed is missing from secure storage', async () => {
    jest.spyOn(encrypted, 'getArkMnemonic').mockResolvedValue(null)
    await expect(
      assertArkSeedUnused({
        mnemonic: MNEMONIC,
        network: 'signet',
        serverId: 'second'
      })
    ).resolves.toBeUndefined()
  })
})

describe('releaseAllArkWalletsAndSubscriptions', () => {
  const walletQueryKey = [...ARK_WALLET_QUERY_KEY, ARK_ACCOUNT.id]

  beforeEach(() => {
    jest.restoreAllMocks()
    queryClient.clear()
  })

  afterEach(() => {
    setArkNotificationSubscription(ARK_ACCOUNT.id, jest.fn())
    forgetArkNotificationSubscription(ARK_ACCOUNT.id)
  })

  it('forgets the subscriptions and open wallet answers, then releases the wallets', async () => {
    const unsubscribe = jest.fn()
    setArkNotificationSubscription(ARK_ACCOUNT.id, unsubscribe)
    setArkNotificationSubscriptionPending('ark-2', true)
    queryClient.setQueryData(walletQueryKey, true)
    const release = jest
      .spyOn(arkApi, 'releaseAllArkWallets')
      .mockResolvedValue()

    await releaseAllArkWalletsAndSubscriptions()

    expect(unsubscribe).toHaveBeenCalledTimes(1)
    expect(hasArkNotificationSubscription(ARK_ACCOUNT.id)).toBe(false)
    expect(isArkNotificationSubscriptionPending('ark-2')).toBe(false)
    expect(queryClient.getQueryData(walletQueryKey)).toBeUndefined()
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('still releases the wallets when an unsubscribe throws', async () => {
    setArkNotificationSubscription(ARK_ACCOUNT.id, () => {
      throw new Error('native unsubscribe failed')
    })
    const release = jest
      .spyOn(arkApi, 'releaseAllArkWallets')
      .mockResolvedValue()

    await expect(releaseAllArkWalletsAndSubscriptions()).rejects.toThrow(
      'native unsubscribe failed'
    )

    expect(release).toHaveBeenCalledTimes(1)
  })
})
