import {
  clearNetworkLog,
  getActiveNetworkTag,
  loadNetworkLog,
  recordNetworkOperation,
  startNetworkEntry,
  withNetworkEvent
} from '@/api/networkLog/recorder'
import {
  NETWORK_LOG_INTERRUPTED_ERROR,
  NETWORK_LOG_MAX_ENTRIES
} from '@/constants/networkLog'
import { mmkvStorage } from '@/storage/mmkv'
import { readNetworkLogEntries } from '@/storage/networkLog'
import { useNetworkLogStore } from '@/store/networkLog'
import { useNetworkLogSettingsStore } from '@/store/networkLogSettings'
import { getNetworkLogEntries, resetNetworkLog } from '@/tests/utils/networkLog'

const REQUEST = {
  event: 'bitcoinTransactionFetch',
  method: 'get',
  url: 'https://example.com/tx/1'
} as const

describe('network log recorder', () => {
  beforeEach(() => {
    resetNetworkLog()
  })

  it('logs pending request, then its result', () => {
    const finish = startNetworkEntry(REQUEST)
    expect(getNetworkLogEntries()).toMatchObject([
      {
        context: 'bitcoin',
        method: 'GET',
        protocol: 'https',
        source: 'js',
        status: 'pending'
      }
    ])

    finish({ error: 'nope', ok: false, statusCode: 500 })
    expect(getNetworkLogEntries()).toMatchObject([
      { error: 'nope', status: 'failed', statusCode: 500 }
    ])
    expect(readNetworkLogEntries()).toMatchObject([{ status: 'failed' }])
  })

  it('prefers context of tag over context of event', () => {
    startNetworkEntry({ ...REQUEST, context: 'explorer' })
    expect(getNetworkLogEntries()[0].context).toBe('explorer')
  })

  it('drops result that arrives after clear', () => {
    const finish = startNetworkEntry(REQUEST)
    clearNetworkLog()
    finish({ ok: true })
    expect(getNetworkLogEntries()).toStrictEqual([])
    expect(readNetworkLogEntries()).toStrictEqual([])
  })

  it('removes entry of request that never left device', () => {
    startNetworkEntry(REQUEST)(null)
    expect(getNetworkLogEntries()).toStrictEqual([])
    expect(readNetworkLogEntries()).toStrictEqual([])
  })

  it('keeps full log when cached images take and return entries', () => {
    for (let count = 0; count < NETWORK_LOG_MAX_ENTRIES; count += 1) {
      startNetworkEntry(REQUEST)
    }
    for (let count = 0; count < 20; count += 1) {
      const finishers = [startNetworkEntry(REQUEST), startNetworkEntry(REQUEST)]
      for (const finish of finishers) {
        finish(null)
      }
    }
    const kept = NETWORK_LOG_MAX_ENTRIES - 2
    expect(getNetworkLogEntries()).toHaveLength(kept)
    expect(readNetworkLogEntries()).toHaveLength(kept)
  })

  it('ignores second result once id is reused', () => {
    const finish = startNetworkEntry(REQUEST)
    finish(null)
    startNetworkEntry(REQUEST)
    finish({ ok: true })
    expect(getNetworkLogEntries()).toMatchObject([{ status: 'pending' }])
  })

  it('writes settings only on change', () => {
    startNetworkEntry(REQUEST)
    const setItem = jest.spyOn(mmkvStorage, 'setItem')
    startNetworkEntry(REQUEST)({ ok: true })
    expect(setItem).not.toHaveBeenCalled()
    useNetworkLogSettingsStore.getState().setEnabled(false)
    expect(setItem).toHaveBeenCalledTimes(1)
    setItem.mockRestore()
  })

  it('logs nothing while disabled', () => {
    useNetworkLogSettingsStore.getState().setEnabled(false)
    startNetworkEntry(REQUEST)({ ok: true })
    expect(getNetworkLogEntries()).toStrictEqual([])
  })

  it.each(['file:///a.png', 'data:image/png;base64,AA', 'blob:1', 'a/b'])(
    'skips local URL %s',
    (url) => {
      startNetworkEntry({ ...REQUEST, url })
      expect(getNetworkLogEntries()).toStrictEqual([])
    }
  )

  it('passes operation result and error through', async () => {
    await expect(recordNetworkOperation(REQUEST, () => 7)).resolves.toBe(7)
    const error = new Error('boom')
    await expect(
      recordNetworkOperation(REQUEST, () => Promise.reject(error))
    ).rejects.toBe(error)
    expect(getNetworkLogEntries()).toMatchObject([
      { status: 'success' },
      { error: 'boom', status: 'failed' }
    ])
  })

  it('leaves persisted settings alone, so full disk cannot fail request', async () => {
    const setItem = jest.spyOn(mmkvStorage, 'setItem')
    await recordNetworkOperation(REQUEST, () => 7)
    expect(setItem).not.toHaveBeenCalled()
    setItem.mockRestore()
  })

  it('logs nothing before stores are connected', () => {
    jest.isolateModules(() => {
      const { startNetworkEntry: startUnconnected } = jest.requireActual<
        typeof import('@/api/networkLog/recorder')
      >('@/api/networkLog/recorder')
      startUnconnected(REQUEST)({ ok: true })
    })
    expect(readNetworkLogEntries()).toStrictEqual([])
  })

  it('restores outer tag after nested tag and after throw', () => {
    withNetworkEvent({ event: 'priceFetch' }, () => {
      expect(() =>
        withNetworkEvent({ event: 'appReleasesFetch' }, () => {
          throw new Error('x')
        })
      ).toThrow('x')
      expect(getActiveNetworkTag()?.event).toBe('priceFetch')
    })
    expect(getActiveNetworkTag()).toBeNull()
  })

  it('keeps newest entries, in memory and on disk', () => {
    const total = NETWORK_LOG_MAX_ENTRIES + 3
    for (let count = 0; count < total; count += 1) {
      startNetworkEntry(REQUEST)
    }
    const newestId = getNetworkLogEntries().at(-1)?.id
    expect(getNetworkLogEntries()).toHaveLength(NETWORK_LOG_MAX_ENTRIES)
    const stored = readNetworkLogEntries()
    expect(stored).toHaveLength(NETWORK_LOG_MAX_ENTRIES)
    expect(stored.at(-1)?.id).toBe(newestId)
  })

  it('reloads entries, marks unfinished ones interrupted, continues ids', () => {
    startNetworkEntry(REQUEST)
    const [{ id }] = getNetworkLogEntries()
    useNetworkLogStore.getState().setEntries([])

    loadNetworkLog()
    expect(getNetworkLogEntries()).toMatchObject([
      { error: NETWORK_LOG_INTERRUPTED_ERROR, id, status: 'failed' }
    ])
    startNetworkEntry(REQUEST)
    expect(getNetworkLogEntries().at(-1)?.id).toBe(id + 1)
  })
})
