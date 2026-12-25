import { useNetworkLogStore } from '@/store/networkLog'
import { withNetworkEvent } from '@/utils/networkLog'

type Listener = (event: { data?: unknown }) => void

class FakeWebSocket {
  static OPEN = 1
  sent: unknown[] = []
  url: string
  private listeners: [string, Listener][] = []

  constructor(url: string) {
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

  open() {
    this.listeners = []
  }

  send() {
    this.emit('load')
  }
}

const fakeFetch = jest.fn()
const getEntries = () => useNetworkLogStore.getState().entries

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
    jest.requireActual('@/utils/networkLogInstall')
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
      withNetworkEvent({ event: 'priceFetch' }, () =>
        fetch('https://a.b/x', init)
      )
    ).resolves.toBe(response)

    expect(fakeFetch).toHaveBeenCalledWith('https://a.b/x', init)
    expect(getEntries()).toMatchObject([
      {
        event: 'priceFetch',
        method: 'POST',
        status: 'failed',
        statusCode: 404
      }
    ])
  })

  it('rethrows fetch error unchanged', async () => {
    const error = new Error('offline')
    fakeFetch.mockRejectedValue(error)
    await expect(fetch('https://a.b/')).rejects.toBe(error)
    expect(getEntries()).toMatchObject([
      { error: 'offline', event: 'unknownRequest', status: 'failed' }
    ])
  })

  it('logs XHR', () => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', 'https://a.b/upload')
    xhr.send()
    expect(getEntries()).toMatchObject([
      { method: 'PUT', status: 'success', statusCode: 201 }
    ])
  })

  it('logs fetch built on XHR once', async () => {
    fakeFetch.mockImplementation(() => {
      const xhr = new XMLHttpRequest()
      xhr.open('GET', 'https://a.b/')
      xhr.send()
      return Promise.resolve({ status: 200 })
    })
    await fetch('https://a.b/')
    expect(getEntries()).toHaveLength(1)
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
    expect(getEntries()).toMatchObject([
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
    expect(getEntries().map(({ status }) => status)).toStrictEqual([
      'success',
      'failed'
    ])
  })

  it('keeps static members of WebSocket', () => {
    expect(WebSocket.OPEN).toBe(1)
  })
})
