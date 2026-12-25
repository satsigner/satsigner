import Constants from 'expo-constants'

import { HTTP_CLIENT_ERROR_RANGE_START } from '@/constants/http'
import {
  NETWORK_LOG_REJECTED_ERROR,
  NETWORK_RESULT_ABORTED,
  NETWORK_RESULT_CANCELLED,
  NETWORK_RESULT_CLOSED,
  NETWORK_RESULT_CONNECT_FAILED,
  NETWORK_RESULT_REQUEST_FAILED,
  NETWORK_RESULT_TIMED_OUT
} from '@/constants/networkLog'
import type {
  NetworkEvent,
  NetworkRequest,
  NetworkResult
} from '@/types/models/NetworkLog'
import {
  getActiveNetworkTag,
  loadNetworkLog,
  networkErrorMessage,
  startNetworkEntry
} from '@/utils/networkLog'
import { classifyUrl } from '@/utils/networkLogClassify'
import { parseNostrAnswer, parseNostrRequest } from '@/utils/networkLogNostr'
import type { NostrRequest } from '@/utils/networkLogNostr'

type FinishNetworkEntry = ReturnType<typeof startNetworkEntry>

const DEFAULT_METHOD = 'GET'

const NOSTR_REQUEST_EVENTS: Record<NostrRequest['type'], NetworkEvent> = {
  AUTH: 'nostrRelayAuth',
  COUNT: 'nostrEventFetch',
  EVENT: 'nostrEventPublish',
  REQ: 'nostrEventFetch'
}

// React Native's own fetch runs on XMLHttpRequest and would be logged twice.
const capture = { insideFetch: false }

/** Bundler traffic of development builds; the app itself never sends it. */
function isDevServerUrl(url: string): boolean {
  const devServerHost = Constants.expoConfig?.hostUri
  return (
    __DEV__ && Boolean(devServerHost) && url.includes(`://${devServerHost}`)
  )
}

function startTaggedEntry(url: string, method?: string): FinishNetworkEntry {
  if (isDevServerUrl(url)) {
    return () => undefined
  }
  const request: NetworkRequest = {
    ...(getActiveNetworkTag() ?? { event: classifyUrl(url) }),
    method,
    url
  }
  return startNetworkEntry(request)
}

function httpResult(statusCode: number): NetworkResult {
  return {
    ok: statusCode > 0 && statusCode < HTTP_CLIENT_ERROR_RANGE_START,
    statusCode
  }
}

function captureFetch(): void {
  const originalFetch = globalThis.fetch

  function callOriginalFetch(...args: Parameters<typeof fetch>) {
    capture.insideFetch = true
    try {
      return originalFetch(...args)
    } finally {
      capture.insideFetch = false
    }
  }

  async function loggedFetch(...args: Parameters<typeof fetch>) {
    const [input, init] = args
    const isRequest = typeof input === 'object' && 'url' in input
    const url = isRequest ? input.url : String(input)
    const method =
      init?.method ?? (isRequest ? input.method : undefined) ?? DEFAULT_METHOD
    const finish = startTaggedEntry(url, method)
    try {
      const response = await callOriginalFetch(...args)
      finish(httpResult(response.status))
      return response
    } catch (error) {
      finish({ error: networkErrorMessage(error), ok: false })
      throw error
    }
  }

  globalThis.fetch = loggedFetch
}

function captureXmlHttpRequest(): void {
  const { prototype } = globalThis.XMLHttpRequest
  const { open, send } = prototype
  const opened = new WeakMap<XMLHttpRequest, { method: string; url: string }>()

  function loggedOpen(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    ...rest: [boolean?, (string | null)?, (string | null)?]
  ) {
    opened.set(this, { method, url: String(url) })
    return Reflect.apply(open, this, [method, url, ...rest])
  }

  function loggedSend(
    this: XMLHttpRequest,
    ...args: Parameters<XMLHttpRequest['send']>
  ) {
    // A send that throws leaves no entry behind; events only follow later.
    send.apply(this, args)
    const request = opened.get(this)
    if (request && !capture.insideFetch) {
      const finish = startTaggedEntry(request.url, request.method)
      this.addEventListener('error', () =>
        finish(NETWORK_RESULT_REQUEST_FAILED)
      )
      this.addEventListener('timeout', () => finish(NETWORK_RESULT_TIMED_OUT))
      this.addEventListener('abort', () => finish(NETWORK_RESULT_ABORTED))
      this.addEventListener('load', () => finish(httpResult(this.status)))
    }
  }

  Object.assign(prototype, { open: loggedOpen, send: loggedSend })
}

/**
 * Logs what a relay socket sends. A subscription or event stays pending until
 * the relay answers it or the socket closes.
 */
function createRelayMessageLog(url: string) {
  const pending = new Map<string, FinishNetworkEntry>()

  function settle(key: string, result: NetworkResult) {
    const finish = pending.get(key)
    pending.delete(key)
    finish?.(result)
  }

  return {
    closed() {
      for (const key of pending.keys()) {
        settle(key, NETWORK_RESULT_CLOSED)
      }
    },
    received(data: unknown) {
      if (pending.size === 0) {
        return
      }
      const answer = parseNostrAnswer(data)
      if (answer) {
        settle(answer.key, {
          error: answer.accepted
            ? undefined
            : (answer.reason ?? NETWORK_LOG_REJECTED_ERROR),
          ok: answer.accepted
        })
      }
    },
    sent(data: unknown) {
      const message = parseNostrRequest(data)
      if (!message) {
        return
      }
      settle(message.key, NETWORK_RESULT_CANCELLED)
      if (message.kind === 'cancel') {
        return
      }
      pending.set(
        message.key,
        startNetworkEntry({
          event: NOSTR_REQUEST_EVENTS[message.type],
          operation: message.type,
          url
        })
      )
    }
  }
}

function captureWebSocket(): void {
  const NativeWebSocket = globalThis.WebSocket

  class LoggedWebSocket extends NativeWebSocket {
    private readonly messageLog: ReturnType<typeof createRelayMessageLog>

    constructor(...args: ConstructorParameters<typeof WebSocket>) {
      super(...args)

      // A constructor that throws leaves no entry behind.
      const url = String(args[0])
      const finish = startTaggedEntry(url)
      const messageLog = createRelayMessageLog(url)
      this.messageLog = messageLog
      this.addEventListener('open', () => finish({ ok: true }))
      this.addEventListener('message', ({ data }) => messageLog.received(data))
      this.addEventListener('error', () =>
        finish(NETWORK_RESULT_CONNECT_FAILED)
      )
      this.addEventListener('close', () => {
        finish(NETWORK_RESULT_CLOSED)
        messageLog.closed()
      })
    }

    override send(data: Parameters<WebSocket['send']>[0]) {
      super.send(data)
      this.messageLog.sent(data)
    }
  }

  globalThis.WebSocket = LoggedWebSocket
}

declare global {
  // eslint-disable-next-line no-var
  var __satsignerNetworkLog__: boolean | undefined
}

/**
 * Starts logging every request made from JavaScript. Runs after Expo installs
 * its fetch and before any library keeps a reference to the globals.
 */
function installNetworkLog(): void {
  if (globalThis.__satsignerNetworkLog__) {
    return
  }
  globalThis.__satsignerNetworkLog__ = true
  loadNetworkLog()
  captureFetch()
  captureXmlHttpRequest()
  captureWebSocket()
}

installNetworkLog()
