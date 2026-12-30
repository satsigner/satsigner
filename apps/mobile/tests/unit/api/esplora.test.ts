import Esplora from '@/api/esplora'
import { getActiveNetworkTag } from '@/api/networkLog/recorder'
import type { EsploraTx } from '@/types/models/Esplora'

const ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'

function tx(txid: string, confirmed = true): EsploraTx {
  return {
    fee: 250,
    locktime: 0,
    size: 200,
    status: { confirmed },
    txid,
    version: 2,
    vin: [],
    vout: [],
    weight: 800
  }
}

function page(prefix: string, size: number) {
  return Array.from({ length: size }, (_, index) => tx(`${prefix}${index}`))
}

function mockPages(...pages: EsploraTx[][]) {
  for (const body of pages) {
    jest.mocked(global.fetch).mockResolvedValueOnce({
      headers: { get: () => 'application/json' },
      json: () => Promise.resolve(body),
      ok: true
    })
  }
}

describe('getAddressTxs', () => {
  beforeEach(() => {
    jest.spyOn(global, 'fetch').mockReset()
  })

  afterAll(() => {
    jest.restoreAllMocks()
  })

  it('pages through servers that return 25 confirmed txs per page', async () => {
    mockPages(page('a', 25), page('b', 25), page('c', 3))

    const txs = await new Esplora('https://x').getAddressTxs(ADDRESS)

    expect(txs).toHaveLength(53)
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(jest.mocked(global.fetch).mock.calls[2][0]).toBe(
      `https://x/address/${ADDRESS}/txs?after_txid=b24`
    )
  })

  it('requests no further page after abort', async () => {
    const controller = new AbortController()
    jest.mocked(global.fetch).mockImplementationOnce(() => {
      controller.abort()
      return Promise.resolve({
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve(page('a', 25)),
        ok: true
      })
    })

    await expect(
      new Esplora('https://x', undefined, controller.signal).getAddressTxs(
        ADDRESS
      )
    ).rejects.toThrow('sync-cancelled')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('pages through servers that return 50 confirmed txs per page', async () => {
    mockPages(page('a', 50), page('b', 10))

    const txs = await new Esplora('https://x').getAddressTxs(ADDRESS)

    expect(txs).toHaveLength(60)
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('does not count mempool txs towards a full page', async () => {
    mockPages([tx('m', false), ...page('a', 24)])

    const txs = await new Esplora('https://x').getAddressTxs(ADDRESS)

    expect(txs).toHaveLength(25)
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('stops at a page of known txids', async () => {
    const first = page('a', 25)
    mockPages(first)

    await new Esplora('https://x').getAddressTxs(
      ADDRESS,
      new Set(first.map((t) => t.txid))
    )

    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('broadcastTransaction', () => {
  beforeEach(() => {
    jest.spyOn(global, 'fetch').mockReset()
  })

  afterAll(() => {
    jest.restoreAllMocks()
  })

  it('explains a rate limited server', async () => {
    jest.mocked(global.fetch).mockResolvedValueOnce({
      headers: { get: () => 'application/json' },
      ok: false,
      status: 429
    })

    await expect(
      new Esplora('https://x').broadcastTransaction('00')
    ).rejects.toThrow('Too many requests')
  })
})

describe('esplora network log', () => {
  it('names broadcast fetch with event + context', async () => {
    const tags: unknown[] = []
    jest.spyOn(global, 'fetch').mockImplementation(() => {
      tags.push(getActiveNetworkTag())
      return Promise.reject(new Error('offline'))
    })

    await expect(
      new Esplora('https://x', 'explorer').broadcastTransaction('00')
    ).rejects.toThrow('offline')

    expect(tags).toStrictEqual([
      { context: 'explorer', event: 'bitcoinTransactionBroadcast' }
    ])
  })
})

function mockText(body: string) {
  jest.mocked(global.fetch).mockResolvedValueOnce({
    headers: { get: () => 'text/plain' },
    ok: true,
    text: () => Promise.resolve(body)
  })
}

describe('esplora connection test', () => {
  const TIMEOUT_MS = 1000

  beforeEach(() => {
    jest.spyOn(global, 'fetch').mockReset()
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('accepts a block height', async () => {
    mockText('283122')
    await expect(Esplora.test('https://esplora', TIMEOUT_MS)).resolves.toBe(
      true
    )
  })

  it.each(['<!doctype html><html></html>', ''])(
    'rejects an answer that is not a height: %p',
    async (body) => {
      mockText(body)
      await expect(Esplora.test('https://esplora', TIMEOUT_MS)).rejects.toThrow(
        'did not return a block height'
      )
    }
  )
})
