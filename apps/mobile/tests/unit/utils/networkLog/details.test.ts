import {
  NETWORK_CONTEXTS,
  NETWORK_EVENTS,
  NETWORK_PROTOCOLS
} from '@/constants/networkLog'
import { t } from '@/locales'
import type { NetworkLogEntry } from '@/types/models/NetworkLog'
import { getNetworkLogDetails } from '@/utils/networkLog/details'

const ENTRY: NetworkLogEntry = {
  context: 'explorer',
  durationMs: 12_340,
  event: 'bitcoinServerConnect',
  id: 1,
  protocol: 'ssl',
  source: 'js',
  status: 'success',
  time: 0,
  timeoutMs: 10_000,
  url: 'ssl://electrum.example:50002'
}

function getValue(entry: NetworkLogEntry, key: string) {
  return getNetworkLogDetails(entry).find((item) => item.key === key)?.value
}

describe('getNetworkLogDetails', () => {
  it('labels and explains values', () => {
    expect(getNetworkLogDetails(ENTRY)).toContainEqual({
      explanation: 'The app opened a connection to a Bitcoin server.',
      key: 'trigger',
      label: 'Trigger',
      value: 'bitcoinServerConnect'
    })
    expect(getValue(ENTRY, 'endpoint')).toBe(ENTRY.url)
    expect(getValue(ENTRY, 'duration')).toBe('12.34 s')
    expect(getValue(ENTRY, 'timeout')).toBe('10 s')
  })

  it('omits absent values, says when duration + timeout unknown', () => {
    const entry = { ...ENTRY, durationMs: undefined, timeoutMs: undefined }
    expect(getValue(entry, 'method')).toBeUndefined()
    expect(getValue(entry, 'error')).toBeUndefined()
    expect(getValue(entry, 'duration')).toBe('No result yet')
    expect(getValue(entry, 'timeout')).toBe('Not recorded')
  })

  it.each([
    ...Object.keys(NETWORK_EVENTS).map((key) => `eventDescription.${key}`),
    ...NETWORK_CONTEXTS.map((key) => `contextDescription.${key}`),
    ...NETWORK_PROTOCOLS.map((key) => `protocolDescription.${key}`)
  ])('has text for %s', (key) => {
    expect(t(`settings.developer.network.${key}`)).not.toMatch(/missing/i)
  })
})
