import { readAddressActivity } from '@/api/addressActivity'
import ElectrumClient from '@/api/electrum'
import Esplora from '@/api/esplora'
import type { EsploraTx } from '@/types/models/Esplora'
import type { Server } from '@/types/settings/blockchain'

jest.mock<typeof import('@/api/electrumReachability')>(
  '@/api/electrumReachability',
  () => ({
    ...jest.requireActual<typeof import('@/api/electrumReachability')>(
      '@/api/electrumReachability'
    ),
    assertElectrumReachable: jest.fn(() => Promise.resolve())
  })
)

const ELECTRUM: Server = {
  backend: 'electrum',
  name: 'electrum',
  network: 'signet',
  url: 'ssl://electrum.example.com:50002'
}

const ESPLORA: Server = {
  backend: 'esplora',
  name: 'esplora',
  network: 'signet',
  url: 'https://esplora.example.com/api'
}

function stubElectrum(
  histories: Awaited<ReturnType<ElectrumClient['getAddressHistories']>>
) {
  const client = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
  const close = jest.spyOn(client, 'close').mockImplementation()
  const getAddressHistories = jest
    .spyOn(client, 'getAddressHistories')
    .mockResolvedValue(histories)
  jest.spyOn(ElectrumClient, 'initClientFromUrl').mockResolvedValue(client)
  return { close, getAddressHistories }
}

describe('readAddressActivity on Electrum', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('splits confirmed and unconfirmed history and closes the client', async () => {
    const { close, getAddressHistories } = stubElectrum([
      [
        { height: 100, tx_hash: 'confirmed' },
        { height: 0, tx_hash: 'mempool' }
      ],
      []
    ])

    const activity = await readAddressActivity(ELECTRUM, ['a', 'b'])

    expect(getAddressHistories).toHaveBeenCalledWith(['a', 'b'])
    expect(activity).toStrictEqual([
      { address: 'a', confirmedCount: 1, unconfirmedTxids: ['mempool'] },
      { address: 'b', confirmedCount: 0, unconfirmedTxids: [] }
    ])
    expect(close).toHaveBeenCalledWith()
  })

  it('does not connect once cancelled', async () => {
    const { getAddressHistories } = stubElectrum([])
    const controller = new AbortController()
    controller.abort()

    await expect(
      readAddressActivity(ELECTRUM, ['a'], { signal: controller.signal })
    ).rejects.toThrow('cancelled')
    expect(ElectrumClient.initClientFromUrl).not.toHaveBeenCalled()
    expect(getAddressHistories).not.toHaveBeenCalled()
  })

  it('rejects when cancelled while connecting, and closes the late client', async () => {
    const client = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    const close = jest.spyOn(client, 'close').mockImplementation()
    const connecting = Promise.withResolvers<ElectrumClient>()
    jest
      .spyOn(ElectrumClient, 'initClientFromUrl')
      .mockReturnValue(connecting.promise)
    const controller = new AbortController()

    const read = readAddressActivity(ELECTRUM, ['a'], {
      signal: controller.signal
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(ElectrumClient.initClientFromUrl).toHaveBeenCalledWith(
      ELECTRUM.url,
      ELECTRUM.network
    )
    controller.abort()

    await expect(read).rejects.toThrow('cancelled')
    expect(close).not.toHaveBeenCalled()
    connecting.resolve(client)
    await connecting.promise
    await Promise.resolve()
    expect(close).toHaveBeenCalledWith()
  })
})

function mempoolTx(txid: string): EsploraTx {
  return {
    fee: 0,
    locktime: 0,
    size: 0,
    status: { confirmed: false },
    txid,
    version: 2,
    vin: [],
    vout: [],
    weight: 0
  }
}

describe('readAddressActivity on Esplora', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('reads counts, and mempool txids only where there are some', async () => {
    jest
      .spyOn(Esplora.prototype, 'getAddressTxCounts')
      .mockImplementation((address: string) =>
        Promise.resolve(
          address === 'a'
            ? { confirmed: 2, mempool: 1 }
            : { confirmed: 0, mempool: 0 }
        )
      )
    const mempool = jest
      .spyOn(Esplora.prototype, 'getAddressTxsInMempool')
      .mockResolvedValue([mempoolTx('pending')])

    const activity = await readAddressActivity(ESPLORA, ['a', 'b'])

    expect(activity).toStrictEqual([
      { address: 'a', confirmedCount: 2, unconfirmedTxids: ['pending'] },
      { address: 'b', confirmedCount: 0, unconfirmedTxids: [] }
    ])
    expect(mempool).toHaveBeenCalledTimes(1)
  })

  it('rejects as soon as it is cancelled mid-request', async () => {
    const pending = Promise.withResolvers<{
      confirmed: number
      mempool: number
    }>()
    jest
      .spyOn(Esplora.prototype, 'getAddressTxCounts')
      .mockReturnValue(pending.promise)
    const controller = new AbortController()

    const read = readAddressActivity(ESPLORA, ['a'], {
      signal: controller.signal
    })
    controller.abort()

    await expect(read).rejects.toThrow('cancelled')
    // The request finishing late is ignored.
    pending.reject(new Error('network down'))
  })
})

describe('readAddressActivity on Bitcoin Core', () => {
  it('is not supported', async () => {
    await expect(
      readAddressActivity({ ...ELECTRUM, backend: 'rpc' }, ['a'])
    ).rejects.toThrow('Electrum or Esplora')
  })
})

describe('readAddressActivity cancelling an Electrum request', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('rejects and closes the socket when cancelled mid-request', async () => {
    const client = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    const pending =
      Promise.withResolvers<
        Awaited<ReturnType<ElectrumClient['getAddressHistories']>>
      >()
    const requested = Promise.withResolvers<undefined>()
    const close = jest.spyOn(client, 'close').mockImplementation()
    jest.spyOn(client, 'getAddressHistories').mockImplementation(() => {
      requested.resolve(undefined)
      return pending.promise
    })
    jest.spyOn(ElectrumClient, 'initClientFromUrl').mockResolvedValue(client)
    const controller = new AbortController()

    const read = readAddressActivity(ELECTRUM, ['a'], {
      signal: controller.signal
    })
    await requested.promise
    controller.abort()

    await expect(read).rejects.toThrow('cancelled')
    expect(close).toHaveBeenCalledWith()
    // The closed socket rejects the request; that late rejection is handled.
    pending.reject(new Error('close connect'))
  })

  it('rejects without reading histories when cancelled mid status hash request', async () => {
    const client = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    const pending =
      Promise.withResolvers<
        Awaited<ReturnType<ElectrumClient['getAddressStatusHashes']>>
      >()
    const requested = Promise.withResolvers<undefined>()
    jest.spyOn(client, 'close').mockImplementation()
    jest.spyOn(client, 'getAddressStatusHashes').mockImplementation(() => {
      requested.resolve(undefined)
      return pending.promise
    })
    const getAddressHistories = jest.spyOn(client, 'getAddressHistories')
    jest.spyOn(ElectrumClient, 'initClientFromUrl').mockResolvedValue(client)
    const controller = new AbortController()

    const read = readAddressActivity(ELECTRUM, ['a'], {
      cachedStatusHashes: {},
      signal: controller.signal
    })
    await requested.promise
    controller.abort()

    await expect(read).rejects.toThrow('cancelled')
    expect(getAddressHistories).not.toHaveBeenCalled()
    pending.reject(new Error('close connect'))
  })
})

const ADDRESS_A = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'
const ADDRESS_B =
  'tb1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3q0sl5k7'

describe('electrumClient.getAddressHistories', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  type BatchAnswer = Awaited<
    ReturnType<ElectrumClient['client']['blockchainScripthash_getHistoryBatch']>
  >

  function clientAnswering(answer: BatchAnswer) {
    const client = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    jest
      .spyOn(client.client, 'blockchainScripthash_getHistoryBatch')
      .mockResolvedValue(answer)
    return client
  }

  it('matches results to addresses by scripthash, not by order', async () => {
    const probe = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    const hashA = probe.addressToScriptHash(ADDRESS_A)
    const hashB = probe.addressToScriptHash(ADDRESS_B)
    const client = clientAnswering([
      { param: hashB, result: [{ height: 5, tx_hash: 'b-tx' }] },
      { param: hashA, result: [] }
    ])

    await expect(
      client.getAddressHistories([ADDRESS_A, ADDRESS_B])
    ).resolves.toStrictEqual([[], [{ height: 5, tx_hash: 'b-tx' }]])
  })

  it('rejects when an address has no answer', async () => {
    const probe = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    const client = clientAnswering([
      { param: probe.addressToScriptHash(ADDRESS_A), result: [] }
    ])

    await expect(
      client.getAddressHistories([ADDRESS_A, ADDRESS_B])
    ).rejects.toThrow('did not return an address history')
  })

  it('rejects when the server answers an address with an error', async () => {
    const probe = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    const client = clientAnswering([
      {
        error: { message: 'history too large' },
        param: probe.addressToScriptHash(ADDRESS_A)
      }
    ])

    await expect(client.getAddressHistories([ADDRESS_A])).rejects.toThrow(
      'did not return an address history'
    )
  })
})

describe('electrumClient.getAddressStatusHashes', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('subscribes in one batch and matches status hashes by scripthash', async () => {
    const client = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    const hashA = client.addressToScriptHash(ADDRESS_A)
    const hashB = client.addressToScriptHash(ADDRESS_B)
    const requestBatch = jest
      .spyOn(client.client, 'requestBatch')
      .mockResolvedValue([
        { param: hashB, result: null },
        { param: hashA, result: 'status-a' }
      ])

    await expect(
      client.getAddressStatusHashes([ADDRESS_A, ADDRESS_B])
    ).resolves.toStrictEqual(['status-a', null])
    expect(requestBatch).toHaveBeenCalledWith(
      'blockchain.scripthash.subscribe',
      [hashA, hashB]
    )
  })

  it('rejects when an address has no status hash', async () => {
    const client = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    jest.spyOn(client.client, 'requestBatch').mockResolvedValue([
      {
        error: { message: 'unknown method' },
        param: client.addressToScriptHash(ADDRESS_A)
      }
    ])

    await expect(client.getAddressStatusHashes([ADDRESS_A])).rejects.toThrow(
      'did not return an address status hash'
    )
  })
})

describe('esplora.getAddressTxCounts', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('reads confirmed and mempool counts', async () => {
    const esplora = new Esplora(ESPLORA.url)
    jest.spyOn(esplora, 'getAddress').mockResolvedValue({
      chain_stats: { tx_count: 3 },
      mempool_stats: { tx_count: 1 }
    })

    await expect(esplora.getAddressTxCounts(ADDRESS_A)).resolves.toStrictEqual({
      confirmed: 3,
      mempool: 1
    })
  })

  it.each([
    ['negative', -1],
    ['fractional', 1.5],
    ['missing', undefined]
  ])('rejects a %s tx_count', async (_case, txCount) => {
    const esplora = new Esplora(ESPLORA.url)
    jest.spyOn(esplora, 'getAddress').mockResolvedValue({
      chain_stats: { tx_count: txCount },
      mempool_stats: { tx_count: 0 }
    })

    await expect(esplora.getAddressTxCounts(ADDRESS_A)).rejects.toThrow(
      'tx_count'
    )
  })
})

describe('readAddressActivity Electrum status-hash caching', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('skips getAddressHistories when cached status hashes match', async () => {
    const client = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    const close = jest.spyOn(client, 'close').mockImplementation()
    const getAddressStatusHashes = jest
      .spyOn(client, 'getAddressStatusHashes')
      .mockResolvedValue(['hash-a', null])
    const getAddressHistories = jest
      .spyOn(client, 'getAddressHistories')
      .mockResolvedValue([])
    jest.spyOn(ElectrumClient, 'initClientFromUrl').mockResolvedValue(client)
    const onStatusHashes = jest.fn()

    const activity = await readAddressActivity(ELECTRUM, ['a', 'b'], {
      cachedStatusHashes: { a: 'hash-a', b: null },
      onStatusHashes
    })

    expect(getAddressStatusHashes).toHaveBeenCalledWith(['a', 'b'])
    expect(getAddressHistories).not.toHaveBeenCalled()
    expect(activity).toStrictEqual([])
    expect(onStatusHashes).toHaveBeenCalledWith({ a: 'hash-a', b: null })
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('fetches history only for addresses whose status hash changed and is non-null', async () => {
    const client = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    jest.spyOn(client, 'close').mockImplementation()
    jest
      .spyOn(client, 'getAddressStatusHashes')
      .mockResolvedValue(['hash-a', 'hash-b-new', null])
    const getAddressHistories = jest
      .spyOn(client, 'getAddressHistories')
      .mockResolvedValue([[{ height: 100, tx_hash: 'tx-1' }]])
    jest.spyOn(ElectrumClient, 'initClientFromUrl').mockResolvedValue(client)
    const onStatusHashes = jest.fn()

    const activity = await readAddressActivity(ELECTRUM, ['a', 'b', 'c'], {
      cachedStatusHashes: { a: 'hash-a', b: 'hash-b-old' },
      onStatusHashes
    })

    expect(getAddressHistories).toHaveBeenCalledWith(['b'])
    expect(activity).toStrictEqual([
      { address: 'c', confirmedCount: 0, unconfirmedTxids: [] },
      { address: 'b', confirmedCount: 1, unconfirmedTxids: [] }
    ])
    expect(onStatusHashes).toHaveBeenCalledWith({
      a: 'hash-a',
      b: 'hash-b-new',
      c: null
    })
  })

  it('falls back to getAddressHistories when scripthash subscribe fails', async () => {
    const client = ElectrumClient.fromUrl(ELECTRUM.url, ELECTRUM.network)
    jest.spyOn(client, 'close').mockImplementation()
    jest
      .spyOn(client, 'getAddressStatusHashes')
      .mockRejectedValue(new Error('unsupported'))
    const getAddressHistories = jest
      .spyOn(client, 'getAddressHistories')
      .mockResolvedValue([[{ height: 0, tx_hash: 'mempool-tx' }]])
    jest.spyOn(ElectrumClient, 'initClientFromUrl').mockResolvedValue(client)

    const activity = await readAddressActivity(ELECTRUM, ['a'], {
      cachedStatusHashes: { a: 'hash-a' }
    })

    expect(getAddressHistories).toHaveBeenCalledWith(['a'])
    expect(activity).toStrictEqual([
      { address: 'a', confirmedCount: 0, unconfirmedTxids: ['mempool-tx'] }
    ])
  })
})
