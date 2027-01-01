import {
  LAST_ROUTE_DENYLIST,
  LAST_ROUTE_MAX_HISTORY_LENGTH,
  LAST_ROUTE_MAX_STORAGE_LENGTH
} from '@/constants/navigation'
import {
  historyFromNavigationState,
  isAuthenticatedRoute,
  isRestorableRoute,
  parseHref,
  parseLastRouteHistory,
  resolveRestorableHistory,
  routeFromSegments,
  serializeHref,
  serializeLastRouteHistory,
  tabHomeRoute
} from '@/utils/lastRoute'
import type {
  LastRoute,
  NavigationStateLike,
  RouteOwnership
} from '@/utils/lastRoute'

const ACCOUNT_ID = 'account-1'
const ARK_ACCOUNT_ID = 'ark-1'
const ECASH_ACCOUNT_ID = 'ecash-1'
const NPUB = 'npub1identity'
const TXID = 'a'.repeat(64)

const OWNERSHIP: RouteOwnership = {
  accountIds: [ACCOUNT_ID],
  arkAccountIds: [ARK_ACCOUNT_ID],
  ecashAccountIds: [ECASH_ACCOUNT_ID],
  identityNpubs: [NPUB]
}

const SAMPLE_PARAMS: Record<string, string> = {
  addr: 'bc1qaddress',
  id: ACCOUNT_ID,
  npub: NPUB,
  txid: TXID
}

function route(pathname: string, params: Record<string, string> = {}) {
  return { params, pathname }
}

function paramsFor(pathname: string) {
  const params: Record<string, string> = {}
  for (const [, name] of pathname.matchAll(/\[(\w+)\]/g)) {
    params[name] = SAMPLE_PARAMS[name]
  }
  return params
}

describe('routeFromSegments', () => {
  it('strips route groups and keeps string params only', () => {
    expect(
      routeFromSegments(
        [
          '(authenticated)',
          '(tabs)',
          '(signer,explorer,converter)',
          'signer',
          'bitcoin',
          'account',
          '[id]'
        ],
        { id: ACCOUNT_ID, list: ['a', 'b'], missing: undefined }
      )
    ).toStrictEqual(route('/signer/bitcoin/account/[id]', { id: ACCOUNT_ID }))
  })

  it('maps the home route to /', () => {
    expect(routeFromSegments(['(authenticated)', '(tabs)'], {}).pathname).toBe(
      '/'
    )
  })
})

describe('isAuthenticatedRoute', () => {
  it('accepts only routes inside the authenticated group', () => {
    expect(isAuthenticatedRoute(['(authenticated)', 'settings'])).toBe(true)
    expect(isAuthenticatedRoute(['unlock'])).toBe(false)
    expect(isAuthenticatedRoute([])).toBe(false)
  })
})

describe('serializeHref / parseHref', () => {
  it('round-trips a route', () => {
    const original: LastRoute = route(
      '/signer/bitcoin/account/[id]/transaction/[txid]',
      { id: ACCOUNT_ID, tab: 'details', txid: TXID }
    )
    expect(parseHref(serializeHref(original))).toStrictEqual(original)
  })

  it.each([
    ['null', null],
    ['empty', ''],
    ['not json', '{not json'],
    ['a json string', '"/settings"'],
    ['an array', '[]'],
    ['missing params', '{"pathname":"/settings"}'],
    ['non-string pathname', '{"pathname":1,"params":{}}'],
    ['non-string param', '{"pathname":"/settings","params":{"a":1}}'],
    [
      'an oversized param',
      serializeHref(route('/settings', { a: 'x'.repeat(5000) }))
    ],
    ['an oversized pathname', serializeHref(route(`/${'a'.repeat(1000)}`))]
  ])('returns null for %s', (_label, raw) => {
    expect(parseHref(raw)).toBeNull()
  })
})

describe('isRestorableRoute', () => {
  it.each([
    route('/settings/security'),
    route('/explorer/transaction/[txid]', { txid: TXID }),
    route('/signer/bitcoin/account/[id]', { id: ACCOUNT_ID }),
    route('/signer/bitcoin/account/[id]/transaction/[txid]', {
      id: ACCOUNT_ID,
      txid: TXID
    }),
    route('/signer/ark/account/[id]', { id: ARK_ACCOUNT_ID }),
    route('/signer/ecash/account/[id]', { id: ECASH_ACCOUNT_ID }),
    route('/signer/nostr/account/[npub]/chat/[peer]', {
      npub: NPUB,
      peer: 'npub1peer'
    })
  ])('restores $pathname', (candidate) => {
    expect(isRestorableRoute(candidate, OWNERSHIP)).toBe(true)
  })

  it('does not restore home, where unlock lands anyway', () => {
    expect(isRestorableRoute(route('/'), OWNERSHIP)).toBe(false)
  })

  it.each(LAST_ROUTE_DENYLIST)(
    'rejects %s and the routes below it',
    (denied) => {
      const params = paramsFor(denied)
      expect(isRestorableRoute(route(denied, params), OWNERSHIP)).toBe(false)
      expect(
        isRestorableRoute(route(`${denied}/nested`, params), OWNERSHIP)
      ).toBe(false)
    }
  )

  it('does not treat a shared prefix as a denylisted route', () => {
    expect(isRestorableRoute(route('/unlocked'), OWNERSHIP)).toBe(true)
  })

  it.each([
    ['bitcoin account', '/signer/bitcoin/account/[id]', { id: 'gone' }],
    ['ark account', '/signer/ark/account/[id]', { id: ACCOUNT_ID }],
    ['ecash account', '/signer/ecash/account/[id]', { id: ACCOUNT_ID }],
    ['nostr identity', '/signer/nostr/account/[npub]', { npub: 'npub1gone' }],
    [
      'account behind a nested screen',
      '/signer/bitcoin/account/[id]/receive',
      { id: 'gone' }
    ]
  ])('rejects a missing %s', (_label, pathname, params) => {
    expect(isRestorableRoute(route(pathname, params), OWNERSHIP)).toBe(false)
  })

  it('rejects a dynamic segment without its param', () => {
    expect(
      isRestorableRoute(route('/explorer/transaction/[txid]'), OWNERSHIP)
    ).toBe(false)
    expect(
      isRestorableRoute(
        route('/explorer/transaction/[txid]', { txid: '' }),
        OWNERSHIP
      )
    ).toBe(false)
  })

  it.each([
    'https://evil.example/settings',
    'satsigner://settings',
    'mailto:someone@example.com',
    '//evil.example/settings',
    '/settings//security',
    'settings',
    '',
    '/settings?x=1',
    '/settings#hash',
    '/../settings',
    '/settings\\evil'
  ])('rejects the non-internal path %s', (pathname) => {
    expect(isRestorableRoute(route(pathname), OWNERSHIP)).toBe(false)
  })
})

function buildTabRootState(
  tab: '(explorer)' | '(signer)' | '(converter)',
  stackState?: NavigationStateLike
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
                        name === tab && stackState
                          ? { name, state: stackState }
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

describe('historyFromNavigationState', () => {
  it('extracts the full stack including nested slot routes and strips home/internal params', () => {
    const state = buildTabRootState('(signer)', {
      index: 3,
      routes: [
        { name: 'index' },
        { name: 'signer/bitcoin/accountList' },
        {
          name: 'signer/bitcoin/account/[id]/index',
          params: {
            __internal_expo_router_no_animation: 'true',
            id: ACCOUNT_ID,
            internal_gestureEnabled: 'true'
          }
        },
        {
          name: 'signer/bitcoin/account/[id]/transaction',
          params: { id: ACCOUNT_ID },
          state: {
            index: 0,
            routes: [
              {
                name: '[txid]/utxo/[vout]/index',
                params: { id: ACCOUNT_ID, txid: TXID, vout: 0 }
              }
            ]
          }
        },
        {
          name: 'settings/index'
        }
      ],
      type: 'stack'
    })

    expect(historyFromNavigationState(state)).toStrictEqual({
      routes: [
        route('/signer/bitcoin/accountList'),
        route('/signer/bitcoin/account/[id]', { id: ACCOUNT_ID }),
        route('/signer/bitcoin/account/[id]/transaction/[txid]/utxo/[vout]', {
          id: ACCOUNT_ID,
          txid: TXID,
          vout: '0'
        })
      ],
      tab: '(signer)'
    })
  })

  it('captures a non-default tab even at its root', () => {
    const state = buildTabRootState('(explorer)')

    expect(historyFromNavigationState(state)).toStrictEqual({
      routes: [],
      tab: '(explorer)'
    })
  })

  it('returns null outside the authenticated group', () => {
    const unlockState: NavigationStateLike = {
      index: 0,
      routes: [
        {
          name: '__root',
          state: {
            index: 0,
            routes: [{ name: 'unlock' }]
          }
        }
      ]
    }

    expect(historyFromNavigationState(unlockState)).toBeNull()
  })
})

describe('serializeLastRouteHistory / parseLastRouteHistory', () => {
  it('round-trips a route history with tab', () => {
    const history = {
      routes: [
        route('/explorer/mempool'),
        route('/explorer/transaction/[txid]', { txid: TXID })
      ],
      tab: '(explorer)' as const
    }

    expect(
      parseLastRouteHistory(serializeLastRouteHistory(history))
    ).toStrictEqual(history)
  })

  it('reads legacy single-route entries as a one-route history', () => {
    const legacy = route('/signer/bitcoin/account/[id]', { id: ACCOUNT_ID })

    expect(parseLastRouteHistory(serializeHref(legacy))).toStrictEqual({
      routes: [legacy]
    })
  })

  it('caps stored routes to the maximum history length, keeping the newest', () => {
    const routes = Array.from(
      { length: LAST_ROUTE_MAX_HISTORY_LENGTH + 5 },
      (_, index) => route(`/settings/step-${index}`)
    )

    const parsed = parseLastRouteHistory(serializeLastRouteHistory({ routes }))

    expect(parsed?.routes).toHaveLength(LAST_ROUTE_MAX_HISTORY_LENGTH)
    expect(parsed?.routes[0]).toStrictEqual(route('/settings/step-5'))
    expect(parsed?.routes.at(-1)).toStrictEqual(
      route(`/settings/step-${LAST_ROUTE_MAX_HISTORY_LENGTH + 4}`)
    )
  })

  it('drops oldest entries to stay within the storage budget while keeping the latest route', () => {
    const routes = Array.from({ length: 12 }, (_, index) =>
      route('/explorer/transaction/[txid]', {
        note: 'x'.repeat(200),
        txid: `${index}`.padStart(64, 'a')
      })
    )

    const serialized = serializeLastRouteHistory({
      routes,
      tab: '(explorer)'
    })
    const parsed = parseLastRouteHistory(serialized)

    expect(serialized.length).toBeLessThanOrEqual(LAST_ROUTE_MAX_STORAGE_LENGTH)
    expect(parsed?.routes.at(-1)).toStrictEqual(routes.at(-1))
    expect(parsed?.routes.length).toBeLessThan(routes.length)
  })
})

describe('resolveRestorableHistory', () => {
  it('keeps restorable ancestors and drops non-restorable intermediate routes', () => {
    const accountList = route('/signer/bitcoin/accountList')
    const goneAccount = route('/signer/bitcoin/account/[id]', { id: 'gone' })
    const security = route('/settings/security')

    expect(
      resolveRestorableHistory(
        { routes: [accountList, goneAccount, security], tab: '(signer)' },
        OWNERSHIP
      )
    ).toStrictEqual({
      routes: [accountList, security],
      tab: '(signer)'
    })
  })

  it('returns null when the top route is denylisted even if ancestors are restorable', () => {
    const accountList = route('/signer/bitcoin/accountList')
    const ioPreview = route(
      '/signer/bitcoin/account/[id]/signAndSend/ioPreview',
      { id: ACCOUNT_ID }
    )

    expect(
      resolveRestorableHistory(
        { routes: [accountList, ioPreview], tab: '(signer)' },
        OWNERSHIP
      )
    ).toBeNull()
  })

  it('preserves a non-default tab root and returns null for the default tab root', () => {
    expect(
      resolveRestorableHistory({ routes: [], tab: '(explorer)' }, OWNERSHIP)
    ).toStrictEqual({ routes: [], tab: '(explorer)' })
    expect(
      resolveRestorableHistory({ routes: [], tab: '(signer)' }, OWNERSHIP)
    ).toBeNull()
  })
})

describe('tabHomeRoute', () => {
  it('maps default or missing tab to / and other tabs to their group root', () => {
    expect(tabHomeRoute()).toBe('/')
    expect(tabHomeRoute('(signer)')).toBe('/')
    expect(tabHomeRoute('(explorer)')).toBe(
      '/(authenticated)/(tabs)/(explorer)'
    )
    expect(tabHomeRoute('(converter)')).toBe(
      '/(authenticated)/(tabs)/(converter)'
    )
  })
})
