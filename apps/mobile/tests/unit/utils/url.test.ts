import {
  getExplorerTxUrl,
  isHttpsUrl,
  isSafeHttpUrl,
  isValidPort,
  isWssUrl
} from '@/utils/url'

describe('getExplorerTxUrl', () => {
  it.each([
    'https://mempool.space/signet/api',
    'https://mempool.space/signet/api/',
    'https://mempool.space/signet/',
    'https://mempool.space/signet'
  ])('opens the web page for %s', (server) => {
    expect(getExplorerTxUrl(server, 'ab12')).toBe(
      'https://mempool.space/signet/tx/ab12'
    )
  })
})

describe('isValidPort', () => {
  it.each(['1', '80', '50002', '65535'])('accepts %s', (port) => {
    expect(isValidPort(port)).toBe(true)
  })

  it.each(['0', '65536', '99999', '', ' 80', '80a', '-1', '1.5'])(
    'rejects %p',
    (port) => {
      expect(isValidPort(port)).toBe(false)
    }
  )
})

describe('isSafeHttpUrl', () => {
  it('allows http and https only', () => {
    expect(isSafeHttpUrl('https://example.com')).toBe(true)
    expect(isSafeHttpUrl('http://example.com/path')).toBe(true)
    expect(isSafeHttpUrl('bitcoin:bc1qxy')).toBe(false)
    expect(isSafeHttpUrl('tel:+15551212')).toBe(false)
    expect(isSafeHttpUrl(['javascript', 'alert(1)'].join(':'))).toBe(false)
    expect(isSafeHttpUrl('not a url')).toBe(false)
  })
})

describe('isHttpsUrl', () => {
  it('allows https only', () => {
    expect(isHttpsUrl(' https://example.com/blob ')).toBe(true)
    expect(isHttpsUrl('http://example.com/blob')).toBe(false)
    expect(isHttpsUrl(['javascript', 'alert(1)'].join(':'))).toBe(false)
    expect(isHttpsUrl('not a url')).toBe(false)
  })
})

describe('isWssUrl', () => {
  it('allows wss only', () => {
    expect(isWssUrl(' wss://relay.example.com ')).toBe(true)
    expect(isWssUrl('ws://relay.example.com')).toBe(false)
    expect(isWssUrl('https://relay.example.com')).toBe(false)
    expect(isWssUrl(['javascript', 'alert(1)'].join(':'))).toBe(false)
    expect(isWssUrl('not a url')).toBe(false)
  })
})
