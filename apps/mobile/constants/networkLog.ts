import type {
  NetworkContext,
  NetworkEvent,
  NetworkLogFilterKey,
  NetworkLogFilters,
  NostrRequestType
} from '@/types/models/NetworkLog'

export const NETWORK_LOG_MAX_ENTRIES = 2000

export const NETWORK_LOG_MAX_URL_LENGTH = 2048
export const NETWORK_LOG_MAX_ERROR_LENGTH = 300

// Servers choose the text of errors, and nostr posts the URLs of images. Input
// is cut to this multiple of the output length before any regex runs, so
// hostile text cannot stall the JS thread.
export const NETWORK_LOG_RAW_LENGTH_FACTOR = 4

export const NETWORK_LOG_INTERRUPTED_ERROR = 'interrupted'
export const NETWORK_LOG_REJECTED_ERROR = 'rejected'

export const NETWORK_RESULT_ABORTED = { error: 'aborted', ok: false }
export const NETWORK_RESULT_CANCELLED = { error: 'cancelled', ok: false }
export const NETWORK_RESULT_CLOSED = { error: 'connection closed', ok: false }
export const NETWORK_RESULT_CONNECT_FAILED = {
  error: 'connection failed',
  ok: false
}
export const NETWORK_RESULT_REQUEST_FAILED = {
  error: 'network error',
  ok: false
}
export const NETWORK_RESULT_TIMED_OUT = { error: 'timeout', ok: false }

export const NETWORK_CONTEXTS = [
  'app',
  'ark',
  'bitcoin',
  'branta',
  'converter',
  'ecash',
  'explorer',
  'lightning',
  'nostr',
  'payjoin',
  'unknown'
] as const

export const NETWORK_PROTOCOLS = [
  'http',
  'https',
  'ssl',
  'tcp',
  'tls',
  'ws',
  'wss'
] as const

export const NETWORK_STATUSES = ['failed', 'pending', 'success'] as const

export const NETWORK_LOG_FIELDS = [
  'time',
  'url',
  'protocol',
  'method',
  'status',
  'event',
  'context',
  'duration',
  'source',
  'error'
] as const

export const NETWORK_LOG_FILTER_KEYS = [
  'context',
  'protocol',
  'method',
  'status'
] as const satisfies NetworkLogFilterKey[]

export const NETWORK_LOG_NO_FILTERS: NetworkLogFilters = {
  context: [],
  method: [],
  protocol: [],
  status: []
}

/** Every event that reaches the network, with the context it belongs to. */
export const NETWORK_EVENTS = {
  appDiagnosticsProbe: 'app',
  appReleasesFetch: 'app',
  arkBoard: 'ark',
  arkExit: 'ark',
  arkFeeFetch: 'ark',
  arkInvoiceCreate: 'ark',
  arkOffboard: 'ark',
  arkOnchainSend: 'ark',
  arkOnchainSync: 'ark',
  arkPaymentSend: 'ark',
  arkPaymentStatusFetch: 'ark',
  arkServerInfoFetch: 'ark',
  arkTipHeightFetch: 'ark',
  arkVtxoRefresh: 'ark',
  arkWalletOpen: 'ark',
  arkWalletSync: 'ark',
  bitcoinAddressFetch: 'bitcoin',
  bitcoinBlockFetch: 'bitcoin',
  bitcoinCoreWalletRequest: 'bitcoin',
  bitcoinFeeFetch: 'bitcoin',
  bitcoinMempoolFetch: 'bitcoin',
  bitcoinMiningFetch: 'bitcoin',
  bitcoinNodeStatsFetch: 'explorer',
  bitcoinServerConnect: 'bitcoin',
  bitcoinServerInfoFetch: 'bitcoin',
  bitcoinTransactionBroadcast: 'bitcoin',
  bitcoinTransactionFetch: 'bitcoin',
  bitcoinWalletSync: 'bitcoin',
  brantaLogoFetch: 'branta',
  brantaPayeeLookup: 'branta',
  ecashMeltQuote: 'ecash',
  ecashMintInfoFetch: 'ecash',
  ecashMintKeysFetch: 'ecash',
  ecashMintQuote: 'ecash',
  ecashMintSubscribe: 'ecash',
  ecashProofStateFetch: 'ecash',
  ecashProofsMelt: 'ecash',
  ecashProofsMint: 'ecash',
  ecashProofsRestore: 'ecash',
  ecashProofsSwap: 'ecash',
  explorerDifficultyFetch: 'explorer',
  lightningAddressCreate: 'lightning',
  lightningBalanceFetch: 'lightning',
  lightningChannelRequest: 'lightning',
  lightningConfigFetch: 'lightning',
  lightningGraphFetch: 'lightning',
  lightningInvoiceDecode: 'lightning',
  lightningInvoiceFetch: 'lightning',
  lightningInvoiceRequest: 'lightning',
  lightningNodeInfoFetch: 'lightning',
  lightningNodeRequest: 'lightning',
  lightningPayDetailsFetch: 'lightning',
  lightningPaymentRequest: 'lightning',
  lightningTransactionRequest: 'lightning',
  lightningWithdraw: 'lightning',
  lightningWithdrawFetch: 'lightning',
  nostrBlossomFetch: 'nostr',
  nostrBlossomUpload: 'nostr',
  nostrEventFetch: 'nostr',
  nostrEventPublish: 'nostr',
  nostrImageDownload: 'nostr',
  nostrImageFetch: 'nostr',
  nostrImageMetadataFetch: 'nostr',
  nostrRelayAuth: 'nostr',
  nostrRelayConnect: 'nostr',
  nostrRelayInfoFetch: 'nostr',
  nostrSignerConnect: 'nostr',
  nostrVideoFetch: 'nostr',
  nostrZapInvoiceRequest: 'nostr',
  payjoinKeysFetch: 'payjoin',
  payjoinRequestPost: 'payjoin',
  priceFetch: 'converter',
  unknownRequest: 'unknown'
} as const satisfies Record<string, NetworkContext>

/**
 * The URL alone is enough to claim funds or read node credentials, so only
 * its origin is logged.
 */
export const NETWORK_EVENTS_SECRET_URL: ReadonlySet<NetworkEvent> = new Set([
  'lightningConfigFetch',
  'lightningWithdraw',
  'lightningWithdrawFetch'
])

export const NETWORK_EVENTS_NOSTR: Record<NostrRequestType, NetworkEvent> = {
  AUTH: 'nostrRelayAuth',
  COUNT: 'nostrEventFetch',
  EVENT: 'nostrEventPublish',
  REQ: 'nostrEventFetch'
}
