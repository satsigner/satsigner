import { fetchForEvent } from '@/api/networkLog/recorder'
import { useNetworkLogStore } from '@/store/networkLog'
import { getNetworkLogEntries } from '@/tests/utils/networkLog'

type Listener = (event: { data?: unknown }) => void

const UNSENDABLE = 'unsendable'

class FakeWebSocket {
  static OPEN = 1
  sent: unknown[] = []
  url: string
  private listeners: [string, Listener][] = []

  constructor(url: string) {
    if (url.includes(UNSENDABLE)) {
      throw new Error('bad url')
    }
    this.url = url
  }

  addEventListener(type: string, listener: Listener) {
    this.listeners.push([type, listener])
  }

  emit(type: string, data?: unknown) {
    for (const [listened, listener] of this.listeners) {
      if (listened === type) {
        listener({ data })
      }
    }
  }

  send(data: unknown) {
    this.sent.push(data)
  }
}

class FakeXhr {
  sent: unknown[] = []
  status = 201
  private listeners: [string, () => void][] = []

  addEventListener(type: string, listener: () => void) {
    this.listeners.push([type, listener])
  }

  emit(type: string) {
    for (const [listened, listener] of this.listeners) {
      if (listened === type) {
        listener()
      }
    }
  }

  open(_method: string, _url: string) {
    this.listeners = []
  }

  send(body?: unknown) {
    if (body === UNSENDABLE) {
      throw new Error('already sent')
    }
    this.sent.push(body)
  }
}

const fakeFetch = jest.fn()

function openXhr(method: string, url: string) {
  const xhr = new XMLHttpRequest()
  if (!(xhr instanceof FakeXhr)) {
    throw new TypeError('expected fake XHR')
  }
  xhr.open(method, url)
  return xhr
}

function openSocket(url: string) {
  const socket = new WebSocket(url)
  if (!(socket instanceof FakeWebSocket)) {
    throw new TypeError('expected fake socket')
  }
  return socket
}

describe('network log capture', () => {
  beforeAll(() => {
    Object.assign(globalThis, {
      WebSocket: FakeWebSocket,
      XMLHttpRequest: FakeXhr,
      fetch: fakeFetch
    })
    jest.requireActual('@/lib/networkLog')
  })

  beforeEach(() => {
    fakeFetch.mockReset()
    useNetworkLogStore.getState().setEntries([])
  })

  it('logs fetch and returns same response', async () => {
    const response = { status: 404 }
    fakeFetch.mockResolvedValue(response)
    const init = { method: 'post' }

    await expect(
      fetchForEvent('priceFetch', 'https://a.b/x', init)
    ).resolves.toBe(response)

    expect(fakeFetch).toHaveBeenCalledWith('https://a.b/x', init)
    expect(getNetworkLogEntries()).toMatchObject([
      {
        event: 'priceFetch',
        method: 'POST',
        status: 'failed',
        statusCode: 404
      }
    ])
  })

  it('keeps request headers + body out of entry', async () => {
    fakeFetch.mockResolvedValue({ status: 200 })
    await fetch('https://a.b/', {
      body: 'body-secret',
      headers: {
        Authorization: 'Basic rpc-secret',
        'Grpc-Metadata-macaroon': 'macaroon-secret'
      },
      method: 'POST'
    })
    expect(getNetworkLogEntries()).toHaveLength(1)
    expect(JSON.stringify(getNetworkLogEntries())).not.toContain('secret')
  })

  it('rethrows fetch error unchanged', async () => {
    const error = new Error('offline')
    fakeFetch.mockRejectedValue(error)
    await expect(fetch('https://a.b/')).rejects.toBe(error)
    expect(getNetworkLogEntries()).toMatchObject([
      { error: 'offline', event: 'unknownRequest', status: 'failed' }
    ])
  })

  it('logs XHR', () => {
    const xhr = openXhr('PUT', 'https://a.b/upload')
    xhr.send()
    xhr.emit('load')
    expect(getNetworkLogEntries()).toMatchObject([
      { method: 'PUT', status: 'success', statusCode: 201 }
    ])
  })

  it.each(['abort', 'error', 'timeout'])('fails XHR on %s', (type) => {
    const xhr = openXhr('GET', 'https://a.b/')
    xhr.send()
    xhr.emit(type)
    expect(getNetworkLogEntries()).toMatchObject([{ status: 'failed' }])
  })

  it('leaves no entry when XHR send or socket creation throws', () => {
    expect(() => openXhr('GET', 'https://a.b/').send(UNSENDABLE)).toThrow(
      'already sent'
    )
    expect(() => openSocket(`wss://${UNSENDABLE}`)).toThrow('bad url')
    expect(getNetworkLogEntries()).toStrictEqual([])
  })

  it('logs fetch built on XHR once', async () => {
    fakeFetch.mockImplementation(() => {
      const xhr = new XMLHttpRequest()
      xhr.open('GET', 'https://a.b/')
      xhr.send()
      return Promise.resolve({ status: 200 })
    })
    await fetch('https://a.b/')
    expect(getNetworkLogEntries()).toHaveLength(1)
  })

  it('logs relay connection, subscription and publish', () => {
    const socket = openSocket('wss://relay.example')
    socket.emit('open')
    socket.send('["REQ","s1",{"kinds":[1]}]')
    socket.send('["EVENT",{"id":"e1"}]')
    socket.emit('message', '["EVENT","s1",{"id":"zz"}]')
    socket.emit('message', '["EOSE","s1"]')
    socket.emit('message', '["OK","e1",false,"blocked"]')

    expect(socket.sent).toHaveLength(2)
    expect(getNetworkLogEntries()).toMatchObject([
      { event: 'nostrRelayConnect', protocol: 'wss', status: 'success' },
      { event: 'nostrEventFetch', operation: 'REQ', status: 'success' },
      { error: 'blocked', event: 'nostrEventPublish', status: 'failed' }
    ])
  })

  it('fails unanswered requests on close', () => {
    const socket = openSocket('wss://relay.example')
    socket.emit('open')
    socket.send('["REQ","s1",{}]')
    socket.emit('close')
    expect(getNetworkLogEntries().map(({ status }) => status)).toStrictEqual([
      'success',
      'failed'
    ])
  })

  it('keeps static members of WebSocket', () => {
    expect(WebSocket.OPEN).toBe(1)
  })
})
