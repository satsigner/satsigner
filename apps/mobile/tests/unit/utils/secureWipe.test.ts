import * as SecureStore from 'expo-secure-store'
import { __store as secureStore } from 'expo-secure-store'

import * as bdk from '@/api/bdk'
import * as networkLog from '@/api/networkLog/recorder'
import { Nip46BunkerService } from '@/api/nostrNip446'
import {
  DURESS_KDF_KEY,
  DURESS_PIN_KEY,
  PIN_KDF_COMMIT_KEY,
  PIN_KDF_KEY,
  PIN_KEY,
  PIN_LENGTH_KEY,
  SALT_KEY,
  SALT_KEY_DURESS
} from '@/config/auth'
import { LAST_ROUTE_STORAGE_KEY } from '@/constants/navigation'
import * as arkLabels from '@/db/mutations/arkLabels'
import * as nostrCache from '@/db/nostrCache'
import * as nostrMessageState from '@/db/nostrMessageState'
import * as nostrProcessedEvents from '@/db/nostrProcessedEvents'
import * as arkWallet from '@/services/arkWallet'
import { getNip46Runtime, registerNip46Session } from '@/services/nip46Sessions'
import * as arkDatadir from '@/storage/arkDatadir'
import {
  persistDevConsoleEntry,
  rotateDevConsoleSession
} from '@/storage/devConsoleLog'
import { readNetworkLogEntries } from '@/storage/networkLog'
import { useArkStore } from '@/store/ark'
import { useAuthStore } from '@/store/auth'
import { useDevConsoleStore } from '@/store/devConsole'
import { useEcashStore } from '@/store/ecash'
import { useNip46Store } from '@/store/nip46'
import { useNostrChatSettingsStore } from '@/store/nostrChatSettings'
import { useNostrIdentityDraftStore } from '@/store/nostrIdentityDraft'
import { useWifSweepDraftStore } from '@/store/wifSweepDraft'
import { getNetworkLogEntries, resetNetworkLog } from '@/tests/utils/networkLog'
import type { ArkAccount } from '@/types/models/Ark'
import type { DevConsoleEntry } from '@/types/models/DevConsole'
import { startAddressSync, walletSyncQueue } from '@/utils/accountSyncRuns'
import * as devConsole from '@/utils/devConsole'
import * as filesystem from '@/utils/filesystem'
import { getPin } from '@/utils/pin'
import { getSessionPinDigest, setSessionPinDigest } from '@/utils/pinSession'
import {
  secureWipeAfterMaxPinTries,
  secureWipeAllWalletData
} from '@/utils/secureWipe'

const sk = (key: string) => `1_${key}`

const PIN_BOUND_KEYS = [
  PIN_KEY,
  SALT_KEY,
  PIN_KDF_KEY,
  PIN_KDF_COMMIT_KEY,
  PIN_LENGTH_KEY,
  DURESS_PIN_KEY,
  DURESS_KDF_KEY,
  SALT_KEY_DURESS
]

const PERSIST_FAILED = 'persist failed'

const ARK_ACCOUNT: ArkAccount = {
  bitcoinAccountId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  id: 'ark-1',
  name: 'Ark',
  network: 'signet',
  serverId: 'second'
}

describe('secureWipeAfterMaxPinTries', () => {
  beforeEach(() => {
    for (const key of Object.keys(secureStore)) {
      delete secureStore[key]
    }
    for (const key of PIN_BOUND_KEYS) {
      secureStore[sk(key)] = `stored-${key}`
    }
    setSessionPinDigest('session-digest')
    useAuthStore.setState({
      duressPinEnabled: true,
      firstTime: false,
      lockTriggered: true,
      pinTries: 5,
      requiresAuth: true
    })
  })

  afterEach(() => {
    jest.restoreAllMocks()
    jest
      .mocked(SecureStore.deleteItemAsync)
      .mockImplementation((key: string) => {
        delete secureStore[key]
        return Promise.resolve()
      })
    useAuthStore.setState(useAuthStore.getInitialState(), true)
  })

  it('leaves no PIN, duress PIN or session key for the next PIN to inherit', async () => {
    await expect(secureWipeAfterMaxPinTries()).resolves.toBe(true)

    for (const key of PIN_BOUND_KEYS) {
      expect(secureStore[sk(key)]).toBeUndefined()
    }
    expect(getSessionPinDigest()).toBeNull()
    await expect(getPin()).rejects.toThrow('PIN unavailable')
  })

  it('drops a backup restore waiting for the next unlock and the page history', async () => {
    useAuthStore.setState({
      pageHistory: ['/signer/bitcoin/account/acc'],
      pendingRecoverData: 'decrypted-backup',
      restoredPublicServerName: 'Mempool'
    })

    await secureWipeAllWalletData()

    expect(useAuthStore.getState().pendingRecoverData).toBeNull()
    expect(useAuthStore.getState().pageHistory).toStrictEqual([])
    expect(useAuthStore.getState().restoredPublicServerName).toBeNull()
  })

  it('waits for the Ark daemons to stop before deleting their datadirs', async () => {
    useArkStore.setState({ accounts: [ARK_ACCOUNT] })
    const stopped: { resolve: () => void } = { resolve: () => undefined }
    jest
      .spyOn(arkWallet, 'releaseAllArkWalletsAndSubscriptions')
      .mockReturnValue(
        new Promise<void>((resolve) => {
          stopped.resolve = resolve
        })
      )
    const deleteDatadir = jest
      .spyOn(arkDatadir, 'deleteArkDatadir')
      .mockResolvedValue()

    const wiping = secureWipeAllWalletData()
    await new Promise((resolve) => {
      setImmediate(resolve)
    })
    expect(deleteDatadir).not.toHaveBeenCalled()

    stopped.resolve()
    await wiping
    expect(deleteDatadir).toHaveBeenCalledWith(ARK_ACCOUNT.id)
  })

  it('stops a running bunker and forgets its sessions', async () => {
    const service = new Nip46BunkerService()
    const disconnect = jest.spyOn(service, 'disconnect').mockReturnValue()
    registerNip46Session('bunker-a', service, new Uint8Array(32))

    await secureWipeAllWalletData()

    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(getNip46Runtime('bunker-a')).toBeNull()
    expect(useNip46Store.getState().sessions).toStrictEqual([])
  })

  it('drops the screen to reopen after unlock', async () => {
    secureStore[sk(LAST_ROUTE_STORAGE_KEY)] = '{"pathname":"/settings"}'

    await secureWipeAllWalletData()

    expect(secureStore[sk(LAST_ROUTE_STORAGE_KEY)]).toBeUndefined()
  })

  it('drops the seed of a nostr identity that was being created', async () => {
    useNostrIdentityDraftStore.getState().startDraft('abandon about')

    await secureWipeAllWalletData()

    expect(useNostrIdentityDraftStore.getState().mnemonic).toBeNull()
  })

  it('drops a private key handed to the sweep or WIF import screen', async () => {
    useWifSweepDraftStore.getState().setDraft({
      destinationAccountId: 'account-1',
      rawKey: '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ'
    })

    await secureWipeAllWalletData()

    expect(useWifSweepDraftStore.getState()).toMatchObject({
      destinationAccountId: null,
      rawKey: null
    })
  })

  it('clears the nostr event cache, dedupe and message state tables', async () => {
    const clearCache = jest.spyOn(nostrCache, 'clearAllCache')
    const clearProcessed = jest.spyOn(
      nostrProcessedEvents,
      'clearNostrProcessedEvents'
    )
    const clearMessageState = jest.spyOn(nostrMessageState, 'clearMessageState')

    await secureWipeAfterMaxPinTries()

    expect(clearCache).toHaveBeenCalledWith()
    expect(clearProcessed).toHaveBeenCalledWith()
    expect(clearMessageState).toHaveBeenCalledWith()
  })

  it('resets the chat settings, which keep a filter and sender trust per identity npub', async () => {
    useNostrChatSettingsStore.getState().setChatFilter('npub1me', 'others')
    useNostrChatSettingsStore
      .getState()
      .setSenderTrust('npub1me', 'a'.repeat(64), 'trusted')
    useNostrChatSettingsStore.getState().setMinInboundPowBits(20)

    await secureWipeAllWalletData()

    expect(useNostrChatSettingsStore.getState().chatFilterByNpub).toStrictEqual(
      {}
    )
    expect(
      useNostrChatSettingsStore.getState().senderTrustByNpub
    ).toStrictEqual({})
    expect(useNostrChatSettingsStore.getState().minInboundPowBits).toBe(0)
  })

  it('drops the dev console log', async () => {
    const line: DevConsoleEntry = {
      id: 0,
      level: 'info',
      message: 'account Savings failed to sync',
      scope: 'sync',
      time: 0
    }
    persistDevConsoleEntry(line)
    useDevConsoleStore.getState().addEntry(line)

    await secureWipeAfterMaxPinTries()

    expect(useDevConsoleStore.getState().entries).toStrictEqual([])
    expect(rotateDevConsoleSession()).toStrictEqual([])
  })

  it('clears network log, dev console unavailable', async () => {
    jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(false)
    resetNetworkLog()
    networkLog.startNetworkEntry({
      event: 'priceFetch',
      url: 'https://example.com/'
    })

    await secureWipeAfterMaxPinTries()

    expect(getNetworkLogEntries()).toStrictEqual([])
    expect(readNetworkLogEntries()).toStrictEqual([])
  })

  it('stops wallet + address syncs before clearing network log', async () => {
    const addressSignal = startAddressSync('watch-only')
    const walletSync = walletSyncQueue.enqueue(
      'acc',
      () => Promise.race<null>([]),
      { timeoutMs: 60_000 }
    )
    const clear = networkLog.clearNetworkLog
    const abortedAtClear: boolean[] = []
    jest.spyOn(networkLog, 'clearNetworkLog').mockImplementationOnce(() => {
      abortedAtClear.push(addressSignal.aborted)
      return clear()
    })

    await secureWipeAllWalletData()

    expect(abortedAtClear).toStrictEqual([true])
    await expect(walletSync).resolves.toBeNull()
    expect(startAddressSync('watch-only').aborted).toBe(false)
  })

  it('reports incomplete wipe, network log not cleared', async () => {
    jest.spyOn(networkLog, 'clearNetworkLog').mockReturnValueOnce(false)
    await expect(secureWipeAfterMaxPinTries()).resolves.toBe(false)
  })

  it('finishes the wipe when the dev console log cannot be cleared', async () => {
    jest.spyOn(devConsole, 'wipeDevConsoleLog').mockImplementation(() => {
      throw new Error('keystore unavailable')
    })

    await expect(secureWipeAfterMaxPinTries()).resolves.toBe(true)

    for (const key of PIN_BOUND_KEYS) {
      expect(secureStore[sk(key)]).toBeUndefined()
    }
  })

  it('stays locked when the PIN material cannot be deleted', async () => {
    jest
      .mocked(SecureStore.deleteItemAsync)
      .mockImplementation((key: string) => {
        if (key === sk(PIN_KEY)) {
          return Promise.reject(new Error('keystore unavailable'))
        }
        delete secureStore[key]
        return Promise.resolve()
      })

    await expect(secureWipeAfterMaxPinTries()).resolves.toBe(false)

    expect(secureStore[sk(PIN_KEY)]).toBe(`stored-${PIN_KEY}`)
    expect(getSessionPinDigest()).toBe('session-digest')
    expect(useAuthStore.getState()).toStrictEqual(
      expect.objectContaining({
        firstTime: false,
        lockTriggered: true,
        requiresAuth: true
      })
    )
  })

  it('stays locked when the wallet wipe rejects', async () => {
    const ecashState = useEcashStore.getState()
    jest.spyOn(useEcashStore, 'getState').mockReturnValue({
      ...ecashState,
      accounts: [],
      clearAllData: () => {
        throw new Error(PERSIST_FAILED)
      }
    })

    await expect(secureWipeAfterMaxPinTries()).resolves.toBe(false)

    expect(secureStore[sk(PIN_KEY)]).toBe(`stored-${PIN_KEY}`)
    expect(useAuthStore.getState()).toStrictEqual(
      expect.objectContaining({
        firstTime: false,
        lockTriggered: true,
        requiresAuth: true
      })
    )
  })

  it('stays locked and retries a secret it could not delete on the next wipe', async () => {
    const mnemonicKey = sk(`ark_mnemonic.${ARK_ACCOUNT.id}`)
    secureStore[mnemonicKey] = 'ark mnemonic'
    useArkStore.setState({ accounts: [ARK_ACCOUNT] })
    jest
      .spyOn(arkWallet, 'releaseAllArkWalletsAndSubscriptions')
      .mockResolvedValue()
    const deleteDatadir = jest
      .spyOn(arkDatadir, 'deleteArkDatadir')
      .mockResolvedValue()
    const failure = { pending: true }
    jest
      .mocked(SecureStore.deleteItemAsync)
      .mockImplementation((key: string) => {
        if (key === mnemonicKey && failure.pending) {
          failure.pending = false
          return Promise.reject(new Error('keystore unavailable'))
        }
        delete secureStore[key]
        return Promise.resolve()
      })

    await expect(secureWipeAfterMaxPinTries()).resolves.toBe(false)

    expect(secureStore[mnemonicKey]).toBe('ark mnemonic')
    expect(secureStore[sk(PIN_KEY)]).toBe(`stored-${PIN_KEY}`)
    expect(deleteDatadir).toHaveBeenCalledWith(ARK_ACCOUNT.id)
    expect(useArkStore.getState().accounts).toStrictEqual([])

    await expect(secureWipeAfterMaxPinTries()).resolves.toBe(true)

    expect(secureStore[mnemonicKey]).toBeUndefined()
    expect(secureStore[sk(PIN_KEY)]).toBeUndefined()
  })

  it('deletes the copies of exported files', async () => {
    const deleteCopies = jest
      .spyOn(filesystem, 'deleteCopiedFiles')
      .mockResolvedValue()

    await secureWipeAllWalletData()

    expect(deleteCopies).toHaveBeenCalledTimes(1)
  })

  it('deletes the wallet databases and the Ark labels', async () => {
    const deleteWalletDbs = jest
      .spyOn(bdk, 'deleteAllWalletDbs')
      .mockResolvedValue()
    const deleteLabels = jest.spyOn(arkLabels, 'deleteAllArkLabels')

    await secureWipeAllWalletData()

    expect(deleteWalletDbs).toHaveBeenCalledTimes(1)
    expect(deleteLabels).toHaveBeenCalledTimes(1)
  })

  it('stays locked when a wallet database cannot be deleted', async () => {
    jest
      .spyOn(bdk, 'deleteAllWalletDbs')
      .mockRejectedValue(new Error('delete failed'))

    await expect(secureWipeAfterMaxPinTries()).resolves.toBe(false)
  })

  it('resets the app to a fresh install', async () => {
    await expect(secureWipeAfterMaxPinTries()).resolves.toBe(true)

    expect(useAuthStore.getState()).toStrictEqual(
      expect.objectContaining({
        duressPinEnabled: false,
        firstTime: true,
        lockTriggered: false,
        pinTries: 0,
        requiresAuth: false
      })
    )
  })
})
