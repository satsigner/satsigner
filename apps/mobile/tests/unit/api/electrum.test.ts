import * as bitcoinjs from 'bitcoinjs-lib'
import TcpSocket from 'react-native-tcp-socket'

import ElectrumClient from '@/api/electrum'
import { ElectrumUtxosRefusedError } from '@/api/electrumRefusal'
import {
  ELECTRUM_CONNECT_TIMEOUT_MS,
  ELECTRUM_CONNECT_TOR_TIMEOUT_MS
} from '@/constants/electrum'
import { useNetworkLogStore } from '@/store/networkLog'
import { getNetworkLogEntries, resetNetworkLog } from '@/tests/utils/networkLog'
import { required } from '@/tests/utils/required'

jest.mock<typeof import('sonner-native')>('sonner-native', () => ({
  toast: { error: jest.fn(), info: jest.fn(), success: jest.fn() }
}))

// secp256k1 generator point — only used to derive a valid address
const PUBKEY = Buffer.from(
  '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',
  'hex'
)

type MockedSocket = { connect: jest.Mock; on: jest.Mock; write: jest.Mock }
const sockets = (TcpSocket.Socket as unknown as { instances: MockedSocket[] })
  .instances

const network = bitcoinjs.networks.bitcoin
const ADDRESS = bitcoinjs.payments.p2wpkh({ network, pubkey: PUBKEY })
  .address as string
const SCRIPT = bitcoinjs.address.toOutputScript(ADDRESS, network)

function buildFundingTx(value: number, outputScript = SCRIPT) {
  const tx = new bitcoinjs.Transaction()
  tx.version = 2
  tx.addInput(Buffer.alloc(32, 0xaa), 0)
  tx.addOutput(outputScript, BigInt(value))
  return tx
}

function makeClient(protocol: 'ssl' | 'tcp' = 'ssl') {
  return ElectrumClient.fromUrl(
    `${protocol}://electrum.example.com:50002`,
    'bitcoin'
  )
}

type MockedInnerClient = {
  blockchainScripthash_listunspent: jest.Mock
  blockchainTransaction_get: jest.Mock
}

function stubInner(client: ElectrumClient): MockedInnerClient {
  const inner = client.client as unknown as MockedInnerClient
  jest.spyOn(inner, 'blockchainScripthash_listunspent').mockImplementation()
  jest.spyOn(inner, 'blockchainTransaction_get').mockImplementation()
  return inner
}

function makeTcpClient() {
  const client = ElectrumClient.fromUrl(
    'tcp://electrum.example.com:50002',
    'bitcoin',
    'explorer'
  )
  return { client, socket: required(sockets.at(-1)) }
}

function emit(socket: MockedSocket, event: string, value: unknown) {
  for (const [listened, listener] of socket.on.mock.calls) {
    if (listened === event) {
      listener(value)
    }
  }
}

async function connectClient(reply: (ids: number[]) => unknown) {
  const { client, socket } = makeTcpClient()
  socket.connect.mockImplementation((_options, onConnect: () => void) =>
    onConnect()
  )
  socket.write.mockImplementation((content: string) => {
    const message: { id: number } | { id: number }[] = JSON.parse(content)
    const ids = [message].flat().map(({ id }) => id)
    queueMicrotask(() =>
      emit(socket, 'data', `${JSON.stringify(reply(ids))}\n`)
    )
  })
  await client.init()
  useNetworkLogStore.getState().setEntries([])
  return client
}

describe('electrumClient network log', () => {
  beforeEach(() => {
    resetNetworkLog()
  })

  it('logs connect with URL + context', async () => {
    const { client, socket } = makeTcpClient()
    socket.connect.mockImplementation((_options, onConnect: () => void) =>
      onConnect()
    )
    await client.client.connectSocket(socket, 50_002, 'electrum.example.com')
    expect(getNetworkLogEntries()).toMatchObject([
      {
        context: 'explorer',
        event: 'bitcoinServerConnect',
        status: 'success',
        timeoutMs: ELECTRUM_CONNECT_TIMEOUT_MS,
        url: 'tcp://electrum.example.com:50002'
      }
    ])
    client.close()
  })

  it('fails entry on connect error, rejects with same error', async () => {
    const { client, socket } = makeTcpClient()
    const connected = client.client.connectSocket(
      socket,
      50_002,
      'electrum.example.com'
    )
    const error = new Error('refused')
    emit(socket, 'error', error)
    await expect(connected).rejects.toBe(error)
    expect(getNetworkLogEntries()).toMatchObject([
      { error: 'refused', status: 'failed' }
    ])
    client.close()
  })

  it('logs request, returns result unchanged', async () => {
    const client = await connectClient(([id]) => ({ id, result: 'banner' }))
    await expect(client.client.server_banner()).resolves.toBe('banner')
    expect(getNetworkLogEntries()).toMatchObject([
      {
        context: 'explorer',
        event: 'bitcoinServerInfoFetch',
        operation: 'server.banner',
        status: 'success'
      }
    ])
    client.close()
  })

  it('logs server error message, rejects with server error', async () => {
    const serverError = { code: 1, message: 'no such tx' }
    const client = await connectClient(([id]) =>
      id === 1 ? { id, result: [] } : { error: serverError, id }
    )
    await expect(client.client.server_banner()).rejects.toStrictEqual(
      serverError
    )
    expect(getNetworkLogEntries()).toMatchObject([
      { error: 'no such tx', status: 'failed' }
    ])
    client.close()
  })

  it('logs batch as one entry, returns results unchanged', async () => {
    const client = await connectClient((ids) =>
      ids.map((id) => ({ id, result: id }))
    )
    const results = await client.client.blockchainScripthash_getHistoryBatch([
      'a',
      'b'
    ])
    expect(results).toMatchObject([{ param: 'a' }, { param: 'b' }])
    expect(getNetworkLogEntries()).toMatchObject([
      {
        context: 'explorer',
        event: 'bitcoinAddressFetch',
        operation: 'blockchain.scripthash.get_history',
        status: 'success'
      }
    ])
    client.close()
  })

  it('fails batch entry when server rejects one item', async () => {
    const client = await connectClient((ids) =>
      ids.map((id, index) =>
        index === 0 ? { id, result: [] } : { error: { message: 'busy' }, id }
      )
    )
    await client.client.blockchainScripthash_getHistoryBatch(['a', 'b'])
    expect(getNetworkLogEntries()).toMatchObject([
      { error: 'busy', status: 'failed' }
    ])
    client.close()
  })

  it('fails entries still open on close', () => {
    const { client } = makeClient('tcp')
    const socket = new TcpSocket.Socket()
    jest.spyOn(socket, 'connect').mockReturnValue(socket)
    void client.connectSocket(socket, 50_002, 'electrum.example.com')
    expect(getNetworkLogEntries()).toMatchObject([
      { event: 'bitcoinServerConnect', status: 'pending' }
    ])
    client.close()
    expect(getNetworkLogEntries()).toMatchObject([
      { error: 'connection closed', status: 'failed' }
    ])
  })
})

describe('electrumClient TLS', () => {
  it('enables certificate verification for ssl connections', () => {
    const tlsSocket = TcpSocket.TLSSocket as unknown as {
      lastOptions?: Record<string, unknown>
    }
    tlsSocket.lastOptions = undefined

    makeClient('ssl')

    expect(tlsSocket.lastOptions).toStrictEqual({ rejectUnauthorized: true })
  })
})

describe('electrumClient connect', () => {
  it.each([
    ['electrum.example.com', ELECTRUM_CONNECT_TIMEOUT_MS],
    [`${'a'.repeat(56)}.onion`, ELECTRUM_CONNECT_TOR_TIMEOUT_MS]
  ])('bounds the connect to %s', (host, connectTimeout) => {
    const firstNewSocket = sockets.length
    const client = ElectrumClient.fromUrl(`ssl://${host}:50002`, 'bitcoin')

    void client.init()

    const connectCalls = sockets
      .slice(firstNewSocket)
      .flatMap((socket) => socket.connect.mock.calls)
    expect(connectCalls).toStrictEqual([
      [{ connectTimeout, host, port: 50_002 }, expect.any(Function)]
    ])
  })

  const tlsFailure = new Error('certificate has expired')

  it.each([
    [
      'Connection refused',
      'Electrum server electrum.example.com:50001 is unreachable (Connection refused)'
    ],
    [undefined, 'Electrum server electrum.example.com:50001 is unreachable'],
    [tlsFailure, 'certificate has expired']
  ])('explains the socket failure %p', async (failure, message) => {
    const firstNewSocket = sockets.length
    const client = ElectrumClient.fromUrl(
      'tcp://electrum.example.com:50001',
      'bitcoin'
    )
    const connecting = client.init()

    for (const socket of sockets.slice(firstNewSocket)) {
      for (const [event, listener] of socket.on.mock.calls) {
        if (event === 'error') {
          listener(failure)
        }
      }
    }

    await expect(connecting).rejects.toThrow(message)
  })
})

describe('electrumClient url validation', () => {
  it('accepts a port within the TCP range', () => {
    expect(() =>
      ElectrumClient.fromUrl('ssl://electrum.example.com:65535', 'bitcoin')
    ).not.toThrow()
  })

  it.each(['0', '65536', '99999'])('rejects port %s', (port) => {
    expect(() =>
      ElectrumClient.fromUrl(`ssl://electrum.example.com:${port}`, 'bitcoin')
    ).toThrow('seems invalid')
  })
})

describe('electrumClient refused UTXO requests', () => {
  it.each([
    { code: -32_603, message: 'Too many unspent transaction outputs (>0).' },
    { code: 1, message: 'Too many unspent outputs' }
  ])('names the server that answered with $message', async (refusal) => {
    const client = makeClient()
    stubInner(client).blockchainScripthash_listunspent.mockRejectedValue(
      refusal
    )

    const failure = await client
      .getAddressUtxos(ADDRESS)
      .catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(ElectrumUtxosRefusedError)
    expect(failure).toMatchObject({
      cause: refusal,
      message: "electrum.example.com can't list the coins of this address",
      server: 'electrum.example.com'
    })
  })

  it('passes a lost connection on unchanged', async () => {
    const client = makeClient()
    const lost = new Error('close connect')
    stubInner(client).blockchainScripthash_listunspent.mockRejectedValue(lost)

    await expect(client.getAddressUtxos(ADDRESS)).rejects.toBe(lost)
  })
})

describe('electrumClient response verification', () => {
  it('accepts UTXOs consistent with their creating transaction', async () => {
    const client = makeClient()
    const inner = stubInner(client)
    const fundingTx = buildFundingTx(100_000)
    const fundingTxid = fundingTx.getId()

    inner.blockchainScripthash_listunspent.mockResolvedValue([
      { height: 800_000, tx_hash: fundingTxid, tx_pos: 0, value: 100_000 }
    ])
    inner.blockchainTransaction_get.mockResolvedValue(fundingTx.toHex())

    const utxos = await client.getAddressUtxos(ADDRESS)
    expect(utxos).toHaveLength(1)
    expect(utxos[0].value).toBe(100_000)
  })

  it('rejects UTXOs with inflated values (fee-inflation attack)', async () => {
    const client = makeClient()
    const inner = stubInner(client)
    const fundingTx = buildFundingTx(100_000)

    inner.blockchainScripthash_listunspent.mockResolvedValue([
      // server claims the UTXO is worth 10x its real value
      {
        height: 800_000,
        tx_hash: fundingTx.getId(),
        tx_pos: 0,
        value: 1_000_000
      }
    ])
    inner.blockchainTransaction_get.mockResolvedValue(fundingTx.toHex())

    await expect(client.getAddressUtxos(ADDRESS)).rejects.toThrow(
      'inconsistent'
    )
  })

  it('rejects UTXOs whose output does not pay the queried address', async () => {
    const client = makeClient()
    const inner = stubInner(client)
    const otherScript = bitcoinjs.address.toOutputScript(
      bitcoinjs.payments.p2wpkh({
        network,
        pubkey: Buffer.from(
          '03c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5',
          'hex'
        )
      }).address as string,
      network
    )
    const fundingTx = buildFundingTx(100_000, otherScript)

    inner.blockchainScripthash_listunspent.mockResolvedValue([
      { height: 800_000, tx_hash: fundingTx.getId(), tx_pos: 0, value: 100_000 }
    ])
    inner.blockchainTransaction_get.mockResolvedValue(fundingTx.toHex())

    await expect(client.getAddressUtxos(ADDRESS)).rejects.toThrow(
      'inconsistent'
    )
  })

  it('rejects transactions that do not match the requested txid', async () => {
    const client = makeClient()
    const inner = stubInner(client)
    const fundingTx = buildFundingTx(100_000)
    const foreignTx = buildFundingTx(42)

    inner.blockchainTransaction_get.mockResolvedValue(foreignTx.toHex())

    await expect(client.getTransactions([fundingTx.getId()])).rejects.toThrow(
      'does not match'
    )
  })

  it('accepts transactions matching the requested txid', async () => {
    const client = makeClient()
    const inner = stubInner(client)
    const fundingTx = buildFundingTx(100_000)

    inner.blockchainTransaction_get.mockResolvedValue(fundingTx.toHex())

    const raws = await client.getTransactions([fundingTx.getId()])
    expect(raws).toStrictEqual([fundingTx.toHex()])
  })
})

describe('electrumClient server version', () => {
  it('returns the software and protocol versions reported by the server', async () => {
    const client = makeClient()
    jest
      .spyOn(client.client, 'server_version')
      .mockResolvedValue(['ElectrumX 1.16.0', '1.4'])

    await expect(client.getServerVersion()).resolves.toStrictEqual([
      'ElectrumX 1.16.0',
      '1.4'
    ])
  })

  it('falls back to empty versions for malformed responses', async () => {
    const client = makeClient()
    jest.spyOn(client.client, 'server_version').mockResolvedValue('ElectrumX')

    await expect(client.getServerVersion()).resolves.toStrictEqual(['', ''])
  })
})

describe('electrumClient address transactions', () => {
  function buildSpendingTx(fundingTx: bitcoinjs.Transaction) {
    const tx = new bitcoinjs.Transaction()
    tx.version = 2
    tx.addInput(fundingTx.getHash(), 0)
    tx.addOutput(SCRIPT, 90_000n)
    return tx
  }

  it('links inputs to the transaction they spend', () => {
    const client = makeClient()
    const fundingTx = buildFundingTx(100_000)
    const spendingTx = buildSpendingTx(fundingTx)

    const [, spending] = client.parseAddressTransactions(
      ADDRESS,
      [fundingTx.toHex(), spendingTx.toHex()],
      [800_000, 800_001],
      [undefined, undefined]
    )

    expect(spending.vin[0].previousOutput).toStrictEqual({
      txid: fundingTx.getId(),
      vout: 0
    })
    expect(spending.sent).toBe(100_000)
  })

  it('links inputs of partial transactions to the transaction they spend', () => {
    const client = makeClient()
    const fundingTx = buildFundingTx(100_000)
    const spendingTx = buildSpendingTx(fundingTx)
    const parsed = client.parseAddressTransactions(
      ADDRESS,
      [fundingTx.toHex(), spendingTx.toHex()],
      [800_000, 800_001],
      [undefined, undefined]
    )

    const [, spending] = client.parseAddressPartialTransactions(ADDRESS, parsed)

    expect(spending.vin[0].previousOutput).toStrictEqual({
      txid: fundingTx.getId(),
      vout: 0
    })
    expect(spending.sent).toBe(100_000)
  })
})

describe('electrumClient verbose transaction lookup', () => {
  it('parses confirmed verbose transaction metadata and verifies txid', async () => {
    const client = makeClient()
    const inner = stubInner(client)
    const tx = buildFundingTx(50_000)
    const txid = tx.getId()
    const blockHash = '00'.repeat(32)

    inner.blockchainTransaction_get.mockResolvedValue({
      blockhash: blockHash,
      blocktime: 1_700_000_000,
      confirmations: 6,
      hex: tx.toHex()
    })

    const result = await client.getTransactionVerbose(txid)

    expect(inner.blockchainTransaction_get).toHaveBeenCalledWith(txid, true)
    expect(result).toStrictEqual({
      blockHash,
      blockHeight: undefined,
      blockTime: 1_700_000_000,
      confirmations: 6,
      confirmed: true,
      hex: tx.toHex()
    })
  })

  it('marks verbose transaction without confirmations as unconfirmed', async () => {
    const client = makeClient()
    const inner = stubInner(client)
    const tx = buildFundingTx(50_000)
    const txid = tx.getId()

    inner.blockchainTransaction_get.mockResolvedValue({
      hex: tx.toHex()
    })

    const result = await client.getTransactionVerbose(txid)

    expect(result).toStrictEqual({
      blockHash: undefined,
      blockHeight: undefined,
      blockTime: undefined,
      confirmations: 0,
      confirmed: false,
      hex: tx.toHex()
    })
  })

  it('rejects verbose transaction when hex does not match requested txid', async () => {
    const client = makeClient()
    const inner = stubInner(client)
    const tx = buildFundingTx(50_000)

    inner.blockchainTransaction_get.mockResolvedValue({
      confirmations: 3,
      hex: tx.toHex()
    })

    await expect(client.getTransactionVerbose('11'.repeat(32))).rejects.toThrow(
      /does not match the requested txid/
    )
  })

  it('queries scripthash history by raw output script hex', async () => {
    const client = makeClient()
    const tx = buildFundingTx(50_000)
    const expectedScriptHash = client.addressToScriptHash(ADDRESS)
    const historySpy = jest
      .spyOn(client.client, 'blockchainScripthash_getHistory')
      .mockResolvedValue([{ height: 850_000, tx_hash: tx.getId() }])

    const history = await client.getScriptHashHistory(
      Buffer.from(SCRIPT).toString('hex')
    )

    expect(historySpy).toHaveBeenCalledWith(expectedScriptHash)
    expect(history).toStrictEqual([{ height: 850_000, tx_hash: tx.getId() }])
  })
})
