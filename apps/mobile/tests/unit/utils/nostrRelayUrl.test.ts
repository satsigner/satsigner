import { isRelayHost, stripRelayProtocol } from '@/utils/nostrRelayUrl'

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
