const RELAY_PROTOCOLS = /^(?:\s*wss?:\/\/)+/i
const RELAY_HOST = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:\/\S*)?$/i

/** Relay addresses are mostly copied as `wss://host`, so drop what the input already shows. */
export function stripRelayProtocol(text: string) {
  return text.replace(RELAY_PROTOCOLS, '').trim()
}

export function isRelayHost(host: string) {
  return RELAY_HOST.test(host)
}
