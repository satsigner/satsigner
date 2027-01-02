import type {
  NETWORK_CONTEXTS,
  NETWORK_EVENTS,
  NETWORK_LOG_FIELDS,
  NETWORK_PROTOCOLS,
  NETWORK_STATUSES
} from '@/constants/networkLog'

export type NetworkContext = (typeof NETWORK_CONTEXTS)[number]
export type NetworkEvent = keyof typeof NETWORK_EVENTS
export type NetworkLogField = (typeof NETWORK_LOG_FIELDS)[number]
export type NetworkProtocol = (typeof NETWORK_PROTOCOLS)[number]
export type NetworkStatus = (typeof NETWORK_STATUSES)[number]

/** `native`: one entry stands for a whole operation run by native code. */
export type NetworkSource = 'js' | 'native'

/** What the app was doing when it made a request. */
export type NetworkTag = {
  /** Defaults to the context of the event. */
  context?: NetworkContext
  event: NetworkEvent
  /** Electrum or RPC method, or Nostr message type. */
  operation?: string
  /** Limit the app itself sets on the request or its connect. */
  timeoutMs?: number
}

export type NetworkRequest = NetworkTag & {
  method?: string
  source?: NetworkSource
  url: string
}

export type NetworkResult = {
  error?: string
  ok: boolean
  statusCode?: number
}

/** `null`: the request turned out not to leave the device. */
export type FinishNetworkEntry = (result: NetworkResult | null) => void

export type NetworkLogEntry = {
  context: NetworkContext
  durationMs?: number
  error?: string
  event: NetworkEvent
  id: number
  method?: string
  operation?: string
  protocol: NetworkProtocol
  source: NetworkSource
  status: NetworkStatus
  statusCode?: number
  time: number
  timeoutMs?: number
  url: string
}

export type NetworkLogFilters = {
  context: NetworkContext[]
  method: string[]
  protocol: NetworkProtocol[]
  status: NetworkStatus[]
}

export type NetworkLogFilterKey = keyof NetworkLogFilters

export type NetworkLogEntriesStore = {
  getState: () => {
    entries: NetworkLogEntry[]
    setEntries: (entries: NetworkLogEntry[]) => void
  }
}

export type NetworkLogSettingsStore = {
  getState: () => { enabled: boolean }
}

export type NostrRequestType = 'AUTH' | 'COUNT' | 'EVENT' | 'REQ'

/** A relay message that expects an answer, keyed so the answer finds it. */
export type NostrRequest = {
  key: string
  kind: 'request'
  type: NostrRequestType
}

export type NostrCancel = { key: string; kind: 'cancel' }

export type NostrAnswer = {
  accepted: boolean
  key: string
  reason?: string
}
