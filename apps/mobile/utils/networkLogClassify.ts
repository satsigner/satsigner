import type { NetworkContext, NetworkEvent } from '@/types/models/NetworkLog'

type EventPattern = readonly [pattern: RegExp, event: NetworkEvent]

const BRANTA_HOST = /^https:\/\/(?:[a-z0-9-]+\.)*branta\.pro(?=[:/?#]|$)/i
const WEBSOCKET_URL = /^wss?:/i

// NUT endpoints of the cashu protocol. The library makes these requests, so
// there is no call site to name them.
const CASHU_EVENTS: readonly EventPattern[] = [
  [/\/v1\/(?:auth\/blind\/)?(?:keys|keysets)(?=[/?#]|$)/, 'ecashMintKeysFetch'],
  [/\/v1\/info(?=[?#]|$)/, 'ecashMintInfoFetch'],
  [/\/v1\/mint\/quote\//, 'ecashMintQuote'],
  [/\/v1\/melt\/quote\//, 'ecashMeltQuote'],
  [/\/v1\/(?:auth\/blind\/)?mint(?=[/?#]|$)/, 'ecashProofsMint'],
  [/\/v1\/melt\//, 'ecashProofsMelt'],
  [/\/v1\/swap(?=[?#]|$)/, 'ecashProofsSwap'],
  [/\/v1\/checkstate(?=[?#]|$)/, 'ecashProofStateFetch'],
  [/\/v1\/restore(?=[?#]|$)/, 'ecashProofsRestore']
]
const CASHU_WEBSOCKET = /\/v1\/ws(?=[?#]|$)/

// Paths shared by Esplora and mempool.space.
const CHAIN_API_EVENTS: readonly EventPattern[] = [
  [/^\/tx\//, 'bitcoinTransactionFetch'],
  [/^\/address\//, 'bitcoinAddressFetch'],
  [/^\/v1\/fees\//, 'bitcoinFeeFetch'],
  [/^\/fee-estimates/, 'bitcoinFeeFetch'],
  [/^\/v1\/(?:historical-price|prices)/, 'priceFetch'],
  [/^\/v1\/(?:difficulty-adjustment|mining)/, 'bitcoinMiningFetch'],
  [/^\/(?:mempool|v1\/statistics)/, 'bitcoinMempoolFetch'],
  [/^\/block/, 'bitcoinBlockFetch']
]

const ELECTRUM_EVENTS: readonly EventPattern[] = [
  [/^blockchain\.transaction\.broadcast$/, 'bitcoinTransactionBroadcast'],
  [/^blockchain\.transaction\./, 'bitcoinTransactionFetch'],
  [/^blockchain\.(?:address|scripthash)\./, 'bitcoinAddressFetch'],
  [/^blockchain\.(?:block|headers)\./, 'bitcoinBlockFetch'],
  [/^blockchain\.(?:estimatefee|relayfee)$/, 'bitcoinFeeFetch'],
  [/^mempool\./, 'bitcoinMempoolFetch'],
  [/^server\./, 'bitcoinServerInfoFetch']
]

const RPC_EVENTS: readonly EventPattern[] = [
  [/^sendrawtransaction$/, 'bitcoinTransactionBroadcast'],
  [/^submitblock$/, 'bitcoinMiningFetch'],
  [/^get(?:rawtransaction|txout)$/, 'bitcoinTransactionFetch'],
  [/^get(?:blocktemplate|mininginfo|networkhashps)$/, 'bitcoinMiningFetch'],
  [/^get(?:blockchaininfo|indexinfo|networkinfo)$/, 'bitcoinServerInfoFetch'],
  [/^getblock/, 'bitcoinBlockFetch'],
  [/^getmempool/, 'bitcoinMempoolFetch'],
  [/^estimatesmartfee$/, 'bitcoinFeeFetch']
]

const LND_EVENTS: readonly EventPattern[] = [
  [/^\/v1\/getinfo/, 'lightningNodeInfoFetch'],
  [/^\/v1\/balance\//, 'lightningBalanceFetch'],
  [/^\/v1\/channels\/transactions/, 'lightningPaymentRequest'],
  [/^\/v1\/payments/, 'lightningPaymentRequest'],
  [/^\/v2\/router\//, 'lightningPaymentRequest'],
  [/^\/v1\/channels/, 'lightningChannelRequest'],
  [/^\/v1\/graph\//, 'lightningGraphFetch'],
  [/^\/v1\/payreq\//, 'lightningInvoiceDecode'],
  [/^\/v1\/invoice/, 'lightningInvoiceFetch'],
  [/^\/v1\/newaddress/, 'lightningAddressCreate'],
  [/^\/v1\/transactions/, 'lightningTransactionRequest']
]

function matchEvent(
  patterns: readonly EventPattern[],
  text: string
): NetworkEvent | undefined {
  return patterns.find(([pattern]) => pattern.test(text))?.[1]
}

/** Event of a request no call site named: library traffic, mostly. */
export function classifyUrl(url: string): NetworkEvent {
  if (WEBSOCKET_URL.test(url)) {
    return CASHU_WEBSOCKET.test(url)
      ? 'ecashMintSubscribe'
      : 'nostrRelayConnect'
  }
  if (BRANTA_HOST.test(url)) {
    return 'brantaPayeeLookup'
  }
  return matchEvent(CASHU_EVENTS, url) ?? 'unknownRequest'
}

export function getChainApiTag(
  path: string,
  method: string,
  context?: NetworkContext
) {
  const event =
    path === '/tx' && method === 'POST'
      ? 'bitcoinTransactionBroadcast'
      : (matchEvent(CHAIN_API_EVENTS, path) ?? 'unknownRequest')
  return { context, event }
}

export function getElectrumTag(operation: string, context?: NetworkContext) {
  const event = matchEvent(ELECTRUM_EVENTS, operation) ?? 'unknownRequest'
  return { context, event, operation }
}

/** Methods outside the node-level table manage or read a Core wallet. */
export function getRpcTag(operation: string, context?: NetworkContext) {
  const event = matchEvent(RPC_EVENTS, operation) ?? 'bitcoinCoreWalletRequest'
  return { context, event, operation }
}

export function getLndEvent(path: string): NetworkEvent {
  return matchEvent(LND_EVENTS, path) ?? 'lightningNodeRequest'
}
