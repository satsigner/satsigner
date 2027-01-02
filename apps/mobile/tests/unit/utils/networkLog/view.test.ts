import { NETWORK_LOG_NO_FILTERS } from '@/constants/networkLog'
import type { NetworkLogEntry } from '@/types/models/NetworkLog'
import {
  describeNetworkLogFilters,
  filterNetworkLog,
  findLatestEntry,
  getNetworkLogFilterOptions,
  networkLogToCsv,
  toggleNetworkLogField,
  toggleNetworkLogFilter
} from '@/utils/networkLog/view'

const ESPLORA: NetworkLogEntry = {
  context: 'explorer',
  durationMs: 12,
  event: 'bitcoinTransactionFetch',
  id: 1,
  method: 'GET',
  protocol: 'https',
  source: 'js',
  status: 'success',
  statusCode: 200,
  time: 0,
  url: 'https://a.b/tx/1'
}
const RELAY: NetworkLogEntry = {
  context: 'nostr',
  error: 'blocked, sorry',
  event: 'nostrEventPublish',
  id: 2,
  operation: 'EVENT',
  protocol: 'wss',
  source: 'js',
  status: 'failed',
  time: 1000,
  url: 'wss://relay.example'
}
const ENTRIES = [ESPLORA, RELAY]
const NO_FILTERS = NETWORK_LOG_NO_FILTERS

describe('filterNetworkLog', () => {
  it('lists newest first', () => {
    expect(filterNetworkLog(ENTRIES, '', NO_FILTERS)).toStrictEqual([
      RELAY,
      ESPLORA
    ])
  })

  it.each([
    ['A.B/TX', ESPLORA],
    ['transactionfetch', ESPLORA],
    ['200', ESPLORA],
    [' event', RELAY],
    ['sorry', RELAY]
  ])('finds "%s"', (query, expected) => {
    expect(filterNetworkLog(ENTRIES, query, NO_FILTERS)).toContain(expected)
  })

  it('combines filters', () => {
    const wss = toggleNetworkLogFilter(NO_FILTERS, 'protocol', 'wss')
    expect(filterNetworkLog(ENTRIES, '', wss)).toStrictEqual([RELAY])
    const both = toggleNetworkLogFilter(wss, 'protocol', 'https')
    expect(filterNetworkLog(ENTRIES, '', both)).toHaveLength(2)
    const none = toggleNetworkLogFilter(wss, 'status', 'success')
    expect(filterNetworkLog(ENTRIES, '', none)).toStrictEqual([])
  })

  it('hides entries without method when method filter set', () => {
    const filters = toggleNetworkLogFilter(NO_FILTERS, 'method', 'GET')
    expect(filterNetworkLog(ENTRIES, '', filters)).toStrictEqual([ESPLORA])
  })
})

describe('findLatestEntry', () => {
  it('returns settled version of shown entry', () => {
    const pending: NetworkLogEntry = { ...ESPLORA, status: 'pending' }
    expect(findLatestEntry(ENTRIES, pending)).toBe(ESPLORA)
  })

  it('keeps shown entry when its id was reused', () => {
    const evicted = { ...ESPLORA, time: 500 }
    expect(findLatestEntry(ENTRIES, evicted)).toBe(evicted)
    expect(findLatestEntry(ENTRIES, null)).toBeNull()
  })
})

describe('network log options', () => {
  it('offers only values present in log', () => {
    expect(getNetworkLogFilterOptions(ENTRIES)).toStrictEqual({
      context: ['explorer', 'nostr'],
      method: ['GET'],
      protocol: ['https', 'wss'],
      status: ['failed', 'success']
    })
  })

  it('describes active query + filters', () => {
    expect(
      describeNetworkLogFilters(' tx ', {
        ...NETWORK_LOG_NO_FILTERS,
        context: ['nostr'],
        status: ['failed']
      })
    ).toStrictEqual(['"tx"', 'nostr', 'Failed'])
    expect(
      describeNetworkLogFilters(' ', NETWORK_LOG_NO_FILTERS)
    ).toStrictEqual([])
  })

  it('keeps last visible field', () => {
    expect(toggleNetworkLogField(['url', 'time'], 'url')).toStrictEqual([
      'time'
    ])
    expect(toggleNetworkLogField(['time'], 'time')).toStrictEqual(['time'])
  })
})

describe('networkLogToCsv', () => {
  it('writes header and quoted rows', () => {
    expect(networkLogToCsv([ESPLORA, RELAY])).toBe(
      [
        'timestamp,url,protocol,method,operation,status,status_code,event,context,duration_ms,source,error',
        '1970-01-01T00:00:00.000Z,https://a.b/tx/1,https,GET,,success,200,bitcoinTransactionFetch,explorer,12,js,',
        '1970-01-01T00:00:01.000Z,wss://relay.example,wss,,EVENT,failed,,nostrEventPublish,nostr,,js,"blocked, sorry"'
      ].join('\n')
    )
  })

  it.each(['=HYPERLINK("x")', '+1', '-1', '@SUM(A1)'])(
    'defuses formula %s',
    (error) => {
      const [, row] = networkLogToCsv([{ ...RELAY, error }]).split('\n')
      expect(row).toContain(`"'${error.replaceAll('"', '""')}"`)
    }
  )

  it('defuses formula behind separator of other locales', () => {
    const url = 'https://a.b/;=HYPERLINK(1)\t@SUM(1)'
    const [, row] = networkLogToCsv([{ ...RELAY, url }]).split('\n')
    expect(row).toContain("https://a.b/;'=HYPERLINK(1)\t'@SUM(1)")
  })
})
