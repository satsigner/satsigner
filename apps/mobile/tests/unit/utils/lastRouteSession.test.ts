import { router } from 'expo-router'
import { __store as secureStore } from 'expo-secure-store'

import { LAST_ROUTE_STORAGE_KEY } from '@/constants/navigation'
import { useAccountsStore } from '@/store/accounts'
import { useAuthStore } from '@/store/auth'
import { useSettingsStore } from '@/store/settings'
import type { Account } from '@/types/models/Account'
import { serializeHref, serializeLastRouteHistory } from '@/utils/lastRoute'
import type { LastRouteHistory, NavigationStateLike } from '@/utils/lastRoute'
import {
  navigateAfterUnlock,
  restoreLastRouteAfterSkippedPin,
  saveLastRoute
} from '@/utils/lastRouteSession'

jest.mock<typeof import('expo-router')>('expo-router', () => ({
  router: { canGoBack: jest.fn(), push: jest.fn(), replace: jest.fn() }
}))
jest.mock<typeof import('@/store/accounts')>('@/store/accounts', () => {
  const { create: createStore } =
    jest.requireActual<typeof import('zustand')>('zustand')
  return {
    useAccountsStore: createStore<{
      accounts: Pick<Account, 'id' | 'passwordProtected'>[]
    }>(() => ({
      accounts: []
    }))
  }
})

const ACCOUNT_ID = 'account-1'
const PROTECTED_ACCOUNT_ID = 'account-protected'
const TXID = 'a'.repeat(64)
const STORE_KEY = `1_${LAST_ROUTE_STORAGE_KEY}`
const ACCOUNT_SEGMENTS = [
  '(authenticated)',
  '(tabs)',
  '(signer,explorer,converter)',
  'signer',
  'bitcoin',
  'account',
  '[id]'
]
const ACCOUNT_LIST_ROUTE = {
  params: {},
  pathname: '/signer/bitcoin/accountList'
}
const ACCOUNT_ROUTE = {
  params: { id: ACCOUNT_ID },
  pathname: '/signer/bitcoin/account/[id]'
}
const TX_ROUTE = {
  params: { id: ACCOUNT_ID, txid: TXID },
  pathname: '/signer/bitcoin/account/[id]/transaction/[txid]'
}
const SETTINGS_ROUTE = {
  params: {},
  pathname: '/settings'
}
const SECURITY_ROUTE = {
  params: {},
  pathname: '/settings/security'
}

function storeRoute(route: {
  pathname: string
  params: Record<string, string>
}) {
  secureStore[STORE_KEY] = serializeHref(route)
}

function storeHistory(history: LastRouteHistory) {
  secureStore[STORE_KEY] = serializeLastRouteHistory(history)
}

function buildRootState(
  tab: '(explorer)' | '(signer)' | '(converter)',
  stackRoutes: NavigationStateLike['routes']
): NavigationStateLike {
  const tabs = ['(explorer)', '(signer)', '(converter)'] as const
  return {
    index: 0,
    routes: [
      {
        name: '__root',
        state: {
          index: 0,
          routes: [
            {
              name: '(authenticated)',
              state: {
                index: 0,
                routes: [
                  {
                    name: '(tabs)',
                    state: {
                      index: tabs.indexOf(tab),
                      routes: tabs.map((name) =>
                        name === tab
                          ? {
                              name,
                              state: {
                                index: stackRoutes.length - 1,
                                routes: stackRoutes,
                                type: 'stack'
                              }
                            }
                          : { name }
                      )
                    }
                  }
                ]
              }
            }
          ]
        }
      }
    ]
  }
}

describe('lastRouteSession', () => {
  beforeEach(() => {
    for (const key of Object.keys(secureStore)) {
      delete secureStore[key]
    }
    jest.clearAllMocks()
    useSettingsStore.setState({ reopenLastScreen: true })
    useAuthStore.setState({ pendingRecoverData: null })
    useAccountsStore.setState({
      accounts: [{ id: ACCOUNT_ID }]
    })
  })

  describe('saveLastRoute', () => {
    it('stores the current authenticated route when rootState is absent', async () => {
      await saveLastRoute({
        searchParams: { id: ACCOUNT_ID },
        segments: ACCOUNT_SEGMENTS
      })

      expect(secureStore[STORE_KEY]).toBe(
        serializeLastRouteHistory({ routes: [ACCOUNT_ROUTE] })
      )
    })

    it('stores the full back stack and active tab from rootState', async () => {
      const rootState = buildRootState('(signer)', [
        { name: 'index' },
        { name: 'signer/bitcoin/accountList' },
        {
          name: 'signer/bitcoin/account/[id]/index',
          params: { id: ACCOUNT_ID }
        },
        {
          name: 'signer/bitcoin/account/[id]/transaction',
          params: { id: ACCOUNT_ID },
          state: {
            index: 0,
            routes: [
              { name: '[txid]/index', params: { id: ACCOUNT_ID, txid: TXID } }
            ]
          }
        }
      ])

      await saveLastRoute({
        rootState,
        searchParams: { id: ACCOUNT_ID, txid: TXID },
        segments: ACCOUNT_SEGMENTS
      })

      expect(secureStore[STORE_KEY]).toBe(
        serializeLastRouteHistory({
          routes: [ACCOUNT_LIST_ROUTE, ACCOUNT_ROUTE, TX_ROUTE],
          tab: '(signer)'
        })
      )
    })

    it('keeps the stored history while the PIN screen is open', async () => {
      storeHistory({
        routes: [ACCOUNT_LIST_ROUTE, ACCOUNT_ROUTE],
        tab: '(signer)'
      })

      await saveLastRoute({
        rootState: {
          index: 0,
          routes: [
            {
              name: '__root',
              state: { index: 0, routes: [{ name: 'unlock' }] }
            }
          ]
        },
        searchParams: {},
        segments: ['unlock']
      })

      expect(secureStore[STORE_KEY]).toBe(
        serializeLastRouteHistory({
          routes: [ACCOUNT_LIST_ROUTE, ACCOUNT_ROUTE],
          tab: '(signer)'
        })
      )
    })

    it('clears the stored history when the top route is a password-protected account', async () => {
      storeHistory({ routes: [ACCOUNT_ROUTE], tab: '(signer)' })
      useAccountsStore.setState({
        accounts: [
          { id: ACCOUNT_ID },
          { id: PROTECTED_ACCOUNT_ID, passwordProtected: true }
        ]
      })

      const rootState = buildRootState('(signer)', [
        { name: 'index' },
        { name: 'signer/bitcoin/accountList' },
        {
          name: 'signer/bitcoin/account/[id]/index',
          params: { id: PROTECTED_ACCOUNT_ID }
        }
      ])

      await saveLastRoute({
        rootState,
        searchParams: { id: PROTECTED_ACCOUNT_ID },
        segments: ACCOUNT_SEGMENTS
      })

      expect(secureStore[STORE_KEY]).toBeUndefined()
    })

    it('strips intermediate password-protected account routes when top route is unprotected', async () => {
      useAccountsStore.setState({
        accounts: [
          { id: ACCOUNT_ID },
          { id: PROTECTED_ACCOUNT_ID, passwordProtected: true }
        ]
      })

      const rootState = buildRootState('(signer)', [
        { name: 'index' },
        { name: 'signer/bitcoin/accountList' },
        {
          name: 'signer/bitcoin/account/[id]/index',
          params: { id: PROTECTED_ACCOUNT_ID }
        },
        { name: 'settings/index' },
        { name: 'settings/security' }
      ])

      await saveLastRoute({
        rootState,
        searchParams: {},
        segments: [
          '(authenticated)',
          '(tabs)',
          '(signer)',
          'settings',
          'security'
        ]
      })

      expect(secureStore[STORE_KEY]).toBe(
        serializeLastRouteHistory({
          routes: [ACCOUNT_LIST_ROUTE, SETTINGS_ROUTE, SECURITY_ROUTE],
          tab: '(signer)'
        })
      )
    })

    it('clears the stored history when on the default home screen', async () => {
      storeHistory({ routes: [ACCOUNT_ROUTE], tab: '(signer)' })

      await saveLastRoute({
        rootState: buildRootState('(signer)', [{ name: 'index' }]),
        searchParams: {},
        segments: ['(authenticated)', '(tabs)', '(signer)']
      })

      expect(secureStore[STORE_KEY]).toBeUndefined()
    })

    it('drops the stored route when the setting is off', async () => {
      storeRoute(ACCOUNT_ROUTE)
      useSettingsStore.setState({ reopenLastScreen: false })

      await saveLastRoute({
        searchParams: { id: ACCOUNT_ID },
        segments: ACCOUNT_SEGMENTS
      })

      expect(secureStore[STORE_KEY]).toBeUndefined()
    })
  })

  describe('navigateAfterUnlock', () => {
    it('rebuilds the full back history in order and forgets it', async () => {
      storeHistory({
        routes: [ACCOUNT_LIST_ROUTE, ACCOUNT_ROUTE, TX_ROUTE],
        tab: '(signer)'
      })

      await navigateAfterUnlock(false)

      expect(router.replace).toHaveBeenCalledWith('/')
      expect(jest.mocked(router.push).mock.calls).toStrictEqual([
        [ACCOUNT_LIST_ROUTE],
        [ACCOUNT_ROUTE],
        [TX_ROUTE]
      ])
      expect(secureStore[STORE_KEY]).toBeUndefined()
    })

    it('restores a non-default tab root underneath its back stack', async () => {
      const mempoolRoute = { params: {}, pathname: '/explorer/mempool' }
      const explorerTxRoute = {
        params: { txid: TXID },
        pathname: '/explorer/transaction/[txid]'
      }
      storeHistory({
        routes: [mempoolRoute, explorerTxRoute],
        tab: '(explorer)'
      })

      await navigateAfterUnlock(false)

      expect(router.replace).toHaveBeenCalledWith(
        '/(authenticated)/(tabs)/(explorer)'
      )
      expect(jest.mocked(router.push).mock.calls).toStrictEqual([
        [mempoolRoute],
        [explorerTxRoute]
      ])
    })

    it('opens home, then a legacy single stored route, and forgets it', async () => {
      storeRoute(ACCOUNT_ROUTE)

      await navigateAfterUnlock(false)

      expect(router.replace).toHaveBeenCalledWith('/')
      expect(router.push).toHaveBeenCalledWith(ACCOUNT_ROUTE)
      expect(secureStore[STORE_KEY]).toBeUndefined()
    })

    it('opens the warning without restoring when it is due', async () => {
      storeRoute(ACCOUNT_ROUTE)

      await navigateAfterUnlock(true)

      expect(router.replace).toHaveBeenCalledWith('/warning')
      expect(router.push).not.toHaveBeenCalled()
      expect(secureStore[STORE_KEY]).toBeUndefined()
    })

    it('stays home when the setting is off', async () => {
      storeRoute(ACCOUNT_ROUTE)
      useSettingsStore.setState({ reopenLastScreen: false })

      await navigateAfterUnlock(false)

      expect(router.replace).toHaveBeenCalledWith('/')
      expect(router.push).not.toHaveBeenCalled()
    })

    it('stays home when the account is gone', async () => {
      storeRoute(ACCOUNT_ROUTE)
      useAccountsStore.setState({ accounts: [] })

      await navigateAfterUnlock(false)

      expect(router.push).not.toHaveBeenCalled()
    })

    it('stays home while a backup restore waits for this unlock', async () => {
      storeRoute(ACCOUNT_ROUTE)
      useAuthStore.setState({ pendingRecoverData: 'backup' })

      await navigateAfterUnlock(false)

      expect(router.push).not.toHaveBeenCalled()
    })

    it('stays home for a denylisted route', async () => {
      storeRoute({
        params: { id: ACCOUNT_ID },
        pathname: '/signer/bitcoin/account/[id]/signAndSend/ioPreview'
      })

      await navigateAfterUnlock(false)

      expect(router.push).not.toHaveBeenCalled()
    })
  })

  describe('restoreLastRouteAfterSkippedPin', () => {
    it('reopens the stored history on a fresh start', async () => {
      storeHistory({
        routes: [ACCOUNT_LIST_ROUTE, ACCOUNT_ROUTE],
        tab: '(signer)'
      })
      jest.mocked(router.canGoBack).mockReturnValue(false)

      await restoreLastRouteAfterSkippedPin()

      expect(router.replace).not.toHaveBeenCalled()
      expect(jest.mocked(router.push).mock.calls).toStrictEqual([
        [ACCOUNT_LIST_ROUTE],
        [ACCOUNT_ROUTE]
      ])
    })

    it('switches to a non-default tab before pushing its history', async () => {
      const mempoolRoute = { params: {}, pathname: '/explorer/mempool' }
      storeHistory({ routes: [mempoolRoute], tab: '(explorer)' })
      jest.mocked(router.canGoBack).mockReturnValue(false)

      await restoreLastRouteAfterSkippedPin()

      expect(router.replace).toHaveBeenCalledWith(
        '/(authenticated)/(tabs)/(explorer)'
      )
      expect(router.push).toHaveBeenCalledWith(mempoolRoute)
    })

    it('leaves a resumed screen alone', async () => {
      storeRoute(ACCOUNT_ROUTE)
      jest.mocked(router.canGoBack).mockReturnValue(true)

      await restoreLastRouteAfterSkippedPin()

      expect(router.push).not.toHaveBeenCalled()
    })
  })
})
