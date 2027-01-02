import { NOSTR_RELAYS, NOSTR_RELAY_PROTOCOL_PREFIX } from '@/constants/nostr'
import type { NostrRelay } from '@/types/models/Nostr'

const RELAY_PROTOCOLS = /^(?:\s*wss?:\/\/)+/i
const RELAY_HOST = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:\/\S*)?$/i

/** Relay addresses are mostly copied as `wss://host`, so drop what the input already shows. */
export function stripRelayProtocol(text: string) {
  return text.replace(RELAY_PROTOCOLS, '').trim()
}

export function isRelayHost(host: string) {
  return RELAY_HOST.test(host)
}

/** The listed relay at this address, or else one named after its host. */
export function relayFromUrl(url: string): NostrRelay {
  return (
    NOSTR_RELAYS.find((relay) => relay.url === url) ?? {
      name: url.replace(NOSTR_RELAY_PROTOCOL_PREFIX, ''),
      url
    }
  )
}

/** Relays the user typed in, which the app does not list itself. */
export function customRelays(urls: string[]) {
  return urls
    .filter((url) => !NOSTR_RELAYS.some((relay) => relay.url === url))
    .map(relayFromUrl)
}

export function searchRelays(relays: NostrRelay[], query: string) {
  const text = query.toLowerCase()
  return relays.filter(
    ({ name, url }) =>
      name.toLowerCase().includes(text) || url.toLowerCase().includes(text)
  )
}

export function addRelayUrl(urls: string[], url: string) {
  return urls.includes(url) ? urls : [...urls, url]
}

export function toggleRelayUrl(urls: string[], url: string) {
  return urls.includes(url)
    ? urls.filter((selected) => selected !== url)
    : [...urls, url]
}
