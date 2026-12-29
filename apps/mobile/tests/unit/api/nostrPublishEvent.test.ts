import { NDKEvent } from '@nostr-dev-kit/ndk'

import { getOrCreateNdk } from '@/api/ndkRegistry'
import { NostrAPI } from '@/api/nostr'
import { connectToFirstRelay } from '@/api/nostrRelayHealth'
import { NostrPublishError } from '@/utils/errors'

jest.mock('@nostr-dev-kit/ndk')
jest.mock<typeof import('@/api/ndkRegistry')>('@/api/ndkRegistry', () => ({
  ...jest.requireActual<typeof import('@/api/ndkRegistry')>(
    '@/api/ndkRegistry'
  ),
  getOrCreateNdk: jest.fn()
}))
jest.mock<typeof import('@/api/nostrRelayHealth')>(
  '@/api/nostrRelayHealth',
  () => ({
    ...jest.requireActual<typeof import('@/api/nostrRelayHealth')>(
      '@/api/nostrRelayHealth'
    ),
    connectToFirstRelay: jest.fn()
  })
)

const GOOD_RELAY = 'wss://good.test'
const BAD_RELAY = 'wss://bad.test'

function makeRelay(url: string) {
  return {
    publish: jest.fn(() =>
      url === BAD_RELAY
        ? Promise.reject(new Error('blocked'))
        : Promise.resolve()
    ),
    url
  }
}

async function publishTo(urls: string[]) {
  const relays = urls.map(makeRelay)
  const ndk = {
    pool: {
      connectedRelays: () => relays,
      relays: new Map(relays.map((relay) => [relay.url, relay]))
    }
  }
  jest.mocked(getOrCreateNdk).mockReturnValue(ndk)
  jest.mocked(connectToFirstRelay).mockResolvedValue()
  const event = new NDKEvent()
  event.sig = 'a'.repeat(128)

  const published = new NostrAPI(urls)
    .publishEvent(event)
    .catch((error: unknown) => error)
  await jest.runAllTimersAsync()
  return published
}

describe('publishEvent', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('returns only the relays that accepted the event', async () => {
    await expect(publishTo([GOOD_RELAY, BAD_RELAY])).resolves.toStrictEqual([
      GOOD_RELAY
    ])
  })

  it('fails when every relay refused the event', async () => {
    await expect(publishTo([BAD_RELAY])).resolves.toBeInstanceOf(
      NostrPublishError
    )
  })
})
