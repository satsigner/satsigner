import * as SecureStore from 'expo-secure-store'

import { PIN_KDF_KEY, PIN_KEY } from '@/config/auth'
import { deleteArkDatadir } from '@/storage/arkDatadir'
import {
  getArkMnemonic,
  getEcashMnemonic,
  getItem,
  setItem,
  storeArkMnemonic,
  storeEcashMnemonic
} from '@/storage/encrypted'
import { mmkvStorage } from '@/storage/mmkv'
import { useArkStore } from '@/store/ark'
import { useAuthStore } from '@/store/auth'
import { useBlockchainStore } from '@/store/blockchain'
import { useChartSettingStore } from '@/store/chartSettings'
import { useDevConsoleStore } from '@/store/devConsole'
import { useEcashStore } from '@/store/ecash'
import { useEnergyStore } from '@/store/energy'
import { useNetworkLogSettingsStore } from '@/store/networkLogSettings'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'
import { usePriceStore } from '@/store/price'
import { useSettingsStore } from '@/store/settings'
import { useWorldClockStore } from '@/store/worldClock'
import { resetToFreshInstall } from '@/utils/factoryReset'

jest.mock<typeof import('@/storage/arkDatadir')>(
  '@/storage/arkDatadir',
  () => ({
    deleteArkDatadir: jest.fn().mockResolvedValue(undefined)
  })
)

const MNEMONIC = 'abandon abandon abandon'
const NPUB = 'npub1test'
const LEFTOVER_KEY = 'leftover'

describe('resetToFreshInstall', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    useArkStore.setState({
      accounts: [
        {
          bitcoinAccountId: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          id: 'ark-1',
          name: 'Ark',
          network: 'signet',
          serverId: 'second'
        }
      ]
    })
    useEcashStore.setState({
      accounts: [
        {
          createdAt: '2026-01-01T00:00:00.000Z',
          hasSeed: true,
          id: 'ecash-1',
          name: 'Nuts'
        }
      ]
    })
    useNostrIdentityStore.setState({
      identities: [{ createdAt: 0, isWatchOnly: true, npub: NPUB }]
    })
    useAuthStore.setState({ firstTime: false, requiresAuth: true })
    mmkvStorage.setItem(LEFTOVER_KEY, 'value')
    await storeArkMnemonic('ark-1', MNEMONIC)
    await storeEcashMnemonic('ecash-1', MNEMONIC)
    await setItem(PIN_KEY, 'pin')
    await setItem(PIN_KDF_KEY, 'kdf')
  })

  it('erases every kind of account with its secrets and the PIN', async () => {
    await resetToFreshInstall()

    expect(useArkStore.getState().accounts).toStrictEqual([])
    expect(useEcashStore.getState().accounts).toStrictEqual([])
    expect(useNostrIdentityStore.getState().identities).toStrictEqual([])
    await expect(getArkMnemonic('ark-1')).resolves.toBeNull()
    await expect(getEcashMnemonic('ecash-1')).resolves.toBeNull()
    expect(deleteArkDatadir).toHaveBeenCalledWith('ark-1')
    await expect(getItem(PIN_KEY)).resolves.toBeNull()
    await expect(getItem(PIN_KDF_KEY)).resolves.toBeNull()
    expect(mmkvStorage.getItem(LEFTOVER_KEY)).toBeNull()
    expect(useAuthStore.getState()).toMatchObject({
      firstTime: true,
      requiresAuth: false
    })
  })

  it('puts every setting back to its default', async () => {
    useAuthStore.setState({
      accountPasswordTriesPolicy: 'delete',
      scramblePinKeyboard: true
    })
    useBlockchainStore.setState({ selectedNetwork: 'testnet' })
    useChartSettingStore.setState({ showOutputField: true })
    useDevConsoleStore.setState({ enabled: true })
    useEnergyStore.setState({ rpcUrl: 'https://node.example' })
    useNetworkLogSettingsStore.setState({ enabled: false })
    usePriceStore.setState({ fiatCurrency: 'EUR' })
    useSettingsStore.setState({ fiatPriceApiUrl: 'https://prices.example' })
    useWorldClockStore.setState({ homeId: 'lisbon' })

    await resetToFreshInstall()

    for (const store of [
      useAuthStore,
      useBlockchainStore,
      useChartSettingStore,
      useDevConsoleStore,
      useEnergyStore,
      useNetworkLogSettingsStore,
      usePriceStore,
      useSettingsStore,
      useWorldClockStore
    ]) {
      expect(store.getState()).toStrictEqual(store.getInitialState())
    }
  })

  it('forgets the payjoin sessions', async () => {
    usePayjoinSessionsStore.setState({ seenInputs: ['txid:0'] })

    await resetToFreshInstall()

    expect(usePayjoinSessionsStore.getState()).toMatchObject({
      seenInputs: [],
      sessions: []
    })
  })

  it('stays locked and keeps the retry list when a secret survives', async () => {
    jest
      .spyOn(SecureStore, 'deleteItemAsync')
      .mockRejectedValueOnce(new Error('keychain busy'))

    await expect(resetToFreshInstall()).rejects.toThrow(
      'Incomplete secure wipe'
    )

    expect(mmkvStorage.getItem(LEFTOVER_KEY)).toBe('value')
    await expect(getItem(PIN_KEY)).resolves.toBe('pin')
    expect(useAuthStore.getState().firstTime).toBe(false)
  })
})
