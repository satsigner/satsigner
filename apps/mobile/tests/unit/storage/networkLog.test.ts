import { createMMKV } from 'react-native-mmkv'

import { NETWORK_LOG_MAX_ENTRIES } from '@/constants/networkLog'
import {
  clearNetworkLogStorage,
  persistNetworkLogEntry,
  readNetworkLogEntries,
  removeNetworkLogEntry
} from '@/storage/networkLog'
import type { NetworkLogEntry } from '@/types/models/NetworkLog'

function buildEntry(id: number): NetworkLogEntry {
  return {
    context: 'bitcoin',
    event: 'bitcoinTransactionFetch',
    id,
    protocol: 'https',
    source: 'js',
    status: 'success',
    time: id,
    url: `https://a.b/${id}`
  }
}

const getStoredIds = () => readNetworkLogEntries().map(({ id }) => id)

describe('network log storage', () => {
  beforeEach(() => {
    clearNetworkLogStorage()
  })

  it.each([
    '{',
    '{"id":1}',
    JSON.stringify({ ...buildEntry(1), event: 'toString' })
  ])('skips invalid stored entry %s', (raw) => {
    persistNetworkLogEntry(buildEntry(0))
    createMMKV({ id: 'mmkv.networklog' }).set('1', raw)
    expect(getStoredIds()).toStrictEqual([0])
  })

  it('overwrites oldest slot once full', () => {
    persistNetworkLogEntry(buildEntry(0))
    persistNetworkLogEntry(buildEntry(1))
    persistNetworkLogEntry(buildEntry(NETWORK_LOG_MAX_ENTRIES))
    expect(getStoredIds()).toStrictEqual([1, NETWORK_LOG_MAX_ENTRIES])
  })

  it('removes entry from reused slot', () => {
    persistNetworkLogEntry(buildEntry(NETWORK_LOG_MAX_ENTRIES + 2))
    removeNetworkLogEntry(NETWORK_LOG_MAX_ENTRIES + 2)
    expect(getStoredIds()).toStrictEqual([])
  })
})
