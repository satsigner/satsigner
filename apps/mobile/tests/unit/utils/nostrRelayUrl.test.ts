import { NOSTR_RELAYS } from '@/constants/nostr'
import {
  addRelayUrl,
  customRelays,
  isRelayHost,
  relayFromUrl,
  searchRelays,
  stripRelayProtocol,
  toggleRelayUrl
} from '@/utils/nostrRelayUrl'

const [LISTED_RELAY] = NOSTR_RELAYS
const CUSTOM_URL = 'wss://relay.example.com'

describe('stripRelayProtocol', () => {
  it.each([
    ['relay.example.com', 'relay.example.com'],
    ['wss://relay.example.com', 'relay.example.com'],
    ['ws://relay.example.com', 'relay.example.com'],
    ['WSS://relay.example.com/inbox', 'relay.example.com/inbox'],
    [' wss://relay.example.com\n', 'relay.example.com'],
    ['wss://wss://relay.example.com', 'relay.example.com'],
    ['wss.example.com', 'wss.example.com'],
    ['wss://', '']
  ])('reads %j as %j', (text, host) => {
    expect(stripRelayProtocol(text)).toBe(host)
  })
})

describe('isRelayHost', () => {
  it.each([
    'relay.example.com',
    'relay.example.com:7777',
    'relay.example.com/',
    'relay.example.com/inbox'
  ])('accepts %s', (host) => {
    expect(isRelayHost(host)).toBe(true)
  })

  it.each([
    '',
    'relay',
    'relay.',
    'https://relay.example.com',
    'relay.example.com other'
  ])('refuses %j', (host) => {
    expect(isRelayHost(host)).toBe(false)
  })
})

describe('relayFromUrl', () => {
  it('keeps the name of a listed relay', () => {
    expect(relayFromUrl(LISTED_RELAY.url)).toStrictEqual(LISTED_RELAY)
  })

  it('names any other relay after its host', () => {
    expect(relayFromUrl(CUSTOM_URL)).toStrictEqual({
      name: 'relay.example.com',
      url: CUSTOM_URL
    })
  })
})

describe('customRelays', () => {
  it('leaves out the relays the app lists itself', () => {
    expect(
      customRelays([LISTED_RELAY.url, CUSTOM_URL]).map(({ url }) => url)
    ).toStrictEqual([CUSTOM_URL])
  })
})

describe('searchRelays', () => {
  const relays = [
    { name: 'Damus', url: 'wss://relay.damus.io' },
    { name: 'Coracle', url: 'wss://bucket.coracle.social' }
  ]

  it.each([
    ['', ['Damus', 'Coracle']],
    ['DAM', ['Damus']],
    ['bucket', ['Coracle']],
    ['nothing', []]
  ])('finds %j by name or address', (query, names) => {
    expect(searchRelays(relays, query).map(({ name }) => name)).toStrictEqual(
      names
    )
  })
})

describe('relay selection', () => {
  it('adds a relay only once', () => {
    expect(addRelayUrl([], CUSTOM_URL)).toStrictEqual([CUSTOM_URL])
    expect(addRelayUrl([CUSTOM_URL], CUSTOM_URL)).toStrictEqual([CUSTOM_URL])
  })

  it('toggles a relay on and off', () => {
    const selected = toggleRelayUrl([LISTED_RELAY.url], CUSTOM_URL)

    expect(selected).toStrictEqual([LISTED_RELAY.url, CUSTOM_URL])
    expect(toggleRelayUrl(selected, LISTED_RELAY.url)).toStrictEqual([
      CUSTOM_URL
    ])
  })
})
