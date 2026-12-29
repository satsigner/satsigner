import type { Account } from '@/types/models/Account'
import { getDeviceSendBlocker } from '@/utils/nostrDeviceChat'

jest.mock<typeof import('@/api/nostr')>('@/api/nostr', () => ({}))
jest.mock<typeof import('@/api/nostrGiftWrap')>(
  '@/api/nostrGiftWrap',
  () => ({})
)
jest.mock<typeof import('@/db/nostrMessageState')>(
  '@/db/nostrMessageState',
  () => ({})
)
jest.mock<typeof import('@/store/accounts')>('@/store/accounts', () => ({}))
jest.mock<typeof import('@/locales')>('@/locales', () => ({
  t: (key: string) => key
}))

const READY = {
  autoSync: true,
  deviceNpub: 'npub1device',
  deviceNsec: 'nsec1device',
  relays: ['wss://test.relay']
}

function accountWith(nostr: Partial<typeof READY>): Account {
  // Test double: only the fields the check reads.
  return { id: 'account-1', nostr: { ...READY, ...nostr } } as Account
}

describe('getDeviceSendBlocker', () => {
  it('lets a configured account send', () => {
    expect(getDeviceSendBlocker(accountWith({}))).toBeNull()
  })

  it('asks for auto sync first', () => {
    expect(getDeviceSendBlocker(undefined)).toBe(
      'common.error.autoSyncMustBeEnabled'
    )
    expect(
      getDeviceSendBlocker(accountWith({ autoSync: false, relays: [] }))
    ).toBe('common.error.autoSyncMustBeEnabled')
  })

  it.each([
    { deviceNsec: undefined },
    { deviceNpub: undefined },
    { relays: [] }
  ])('reports missing config %j', (nostr) => {
    expect(getDeviceSendBlocker(accountWith(nostr))).toBe(
      'common.error.missingRequiredNostrConfig'
    )
  })
})
