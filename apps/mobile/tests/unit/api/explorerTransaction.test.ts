import * as bitcoinjs from 'bitcoinjs-lib'

import ElectrumClient from '@/api/electrum'
import Esplora from '@/api/esplora'
import {
  fetchExplorerTransactionFromElectrum,
  fetchExplorerTransactionFromEsplora,
  fetchExplorerTransactionFromRpc,
  resolveExplorerTxStatus
} from '@/api/explorerTransaction'
import BitcoinRpc from '@/api/rpc'
import { required } from '@/tests/utils/required'

const PUBKEY = Buffer.from(
  '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',
  'hex'
)
const BITCOIN_NET = bitcoinjs.networks.bitcoin
const ADDRESS = required(
  bitcoinjs.payments.p2wpkh({
    network: BITCOIN_NET,
    pubkey: PUBKEY
  }).address
)
const SCRIPT = bitcoinjs.address.toOutputScript(ADDRESS, BITCOIN_NET)

function buildSampleTx(value = 75_000) {
  const tx = new bitcoinjs.Transaction()
  tx.version = 2
  tx.addInput(Buffer.alloc(32, 0xbb), 0)
  tx.addOutput(SCRIPT, BigInt(value))
  return tx
}

describe('fetchExplorerTransactionFromElectrum', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('returns confirmation count and derives block height from verbose Electrum response', async () => {
    const tx = buildSampleTx()
    const txid = tx.getId()
    const blockHash = 'aa'.repeat(32)
    const mockClient = {
      close: jest.fn(),
      getBlockTimestamp: jest.fn(),
      getScriptHashHistory: jest.fn(),
      getTransactionRaw: jest.fn(),
      getTransactionVerbose: jest.fn().mockResolvedValue({
        blockHash,
        blockHeight: undefined,
        blockTime: 1_700_000_123,
        confirmations: 4,
        confirmed: true,
        hex: tx.toHex()
      }),
      subscribeToBlockHeaders: jest.fn().mockResolvedValue({ height: 850_003 })
    }
    jest
      .spyOn(ElectrumClient, 'initClientFromUrl')
      .mockResolvedValue(mockClient as unknown as ElectrumClient)

    const result = await fetchExplorerTransactionFromElectrum(
      txid,
      'ssl://electrum.example.com:50002',
      'bitcoin',
      jest.fn()
    )

    expect(result.txid).toBe(txid)
    expect(result.status).toStrictEqual({
      blockHash,
      blockHeight: 850_000,
      blockTime: 1_700_000_123,
      confirmations: 4,
      confirmed: true
    })
    expect(mockClient.close).toHaveBeenCalledTimes(1)
  })

  it('skips header subscribe when verbose response already provides block height', async () => {
    const tx = buildSampleTx()
    const txid = tx.getId()
    const mockClient = {
      close: jest.fn(),
      getTransactionVerbose: jest.fn().mockResolvedValue({
        blockHash: 'cc'.repeat(32),
        blockHeight: 850_000,
        blockTime: 1_700_000_123,
        confirmations: 10,
        confirmed: true,
        hex: tx.toHex()
      }),
      subscribeToBlockHeaders: jest.fn()
    }
    jest
      .spyOn(ElectrumClient, 'initClientFromUrl')
      .mockResolvedValue(mockClient as unknown as ElectrumClient)

    const result = await fetchExplorerTransactionFromElectrum(
      txid,
      'ssl://electrum.example.com:50002',
      'bitcoin',
      jest.fn()
    )

    expect(mockClient.subscribeToBlockHeaders).not.toHaveBeenCalled()
    expect(result.status?.blockHeight).toBe(850_000)
    expect(result.status?.confirmations).toBe(10)
  })

  it('reports unconfirmed status from verbose Electrum response', async () => {
    const tx = buildSampleTx()
    const txid = tx.getId()
    const mockClient = {
      close: jest.fn(),
      getTransactionVerbose: jest.fn().mockResolvedValue({
        blockHash: undefined,
        blockHeight: undefined,
        blockTime: undefined,
        confirmations: 0,
        confirmed: false,
        hex: tx.toHex()
      }),
      subscribeToBlockHeaders: jest.fn()
    }
    jest
      .spyOn(ElectrumClient, 'initClientFromUrl')
      .mockResolvedValue(mockClient as unknown as ElectrumClient)

    const result = await fetchExplorerTransactionFromElectrum(
      txid,
      'ssl://electrum.example.com:50002',
      'bitcoin',
      jest.fn()
    )

    expect(result.status).toStrictEqual({
      blockHash: undefined,
      blockHeight: undefined,
      blockTime: undefined,
      confirmations: 0,
      confirmed: false
    })
    expect(mockClient.subscribeToBlockHeaders).not.toHaveBeenCalled()
  })

  it('falls back to raw hex + scripthash history when verbose is unsupported (confirmed)', async () => {
    const tx = buildSampleTx()
    const txid = tx.getId()
    const mockClient = {
      close: jest.fn(),
      getBlockTimestamp: jest.fn().mockResolvedValue(1_700_000_500),
      getScriptHashHistory: jest
        .fn()
        .mockResolvedValue([{ height: 850_000, tx_hash: txid }]),
      getTransactionRaw: jest.fn().mockResolvedValue(tx.toHex()),
      getTransactionVerbose: jest
        .fn()
        .mockRejectedValue(new Error('verbose transactions unsupported')),
      subscribeToBlockHeaders: jest.fn().mockResolvedValue({ height: 850_005 })
    }
    jest
      .spyOn(ElectrumClient, 'initClientFromUrl')
      .mockResolvedValue(mockClient as unknown as ElectrumClient)

    const result = await fetchExplorerTransactionFromElectrum(
      txid,
      'ssl://electrum.example.com:50002',
      'bitcoin',
      jest.fn()
    )

    expect(result.status).toStrictEqual({
      blockHeight: 850_000,
      blockTime: 1_700_000_500,
      confirmations: 6,
      confirmed: true
    })
    expect(mockClient.close).toHaveBeenCalledTimes(1)
  })

  it('falls back to raw hex + scripthash history when verbose is unsupported (unconfirmed)', async () => {
    const tx = buildSampleTx()
    const txid = tx.getId()
    const mockClient = {
      close: jest.fn(),
      getBlockTimestamp: jest.fn(),
      getScriptHashHistory: jest
        .fn()
        .mockResolvedValue([{ height: 0, tx_hash: txid }]),
      getTransactionRaw: jest.fn().mockResolvedValue(tx.toHex()),
      getTransactionVerbose: jest
        .fn()
        .mockRejectedValue(new Error('verbose transactions unsupported')),
      subscribeToBlockHeaders: jest.fn().mockResolvedValue({ height: 850_005 })
    }
    jest
      .spyOn(ElectrumClient, 'initClientFromUrl')
      .mockResolvedValue(mockClient as unknown as ElectrumClient)

    const result = await fetchExplorerTransactionFromElectrum(
      txid,
      'ssl://electrum.example.com:50002',
      'bitcoin',
      jest.fn()
    )

    expect(result.status).toStrictEqual({
      confirmations: 0,
      confirmed: false
    })
  })

  it('still returns decoded tx when both verbose and scripthash fallback fail', async () => {
    const tx = buildSampleTx()
    const txid = tx.getId()
    const mockClient = {
      close: jest.fn(),
      getScriptHashHistory: jest
        .fn()
        .mockRejectedValue(new Error('history too large')),
      getTransactionRaw: jest.fn().mockResolvedValue(tx.toHex()),
      getTransactionVerbose: jest
        .fn()
        .mockRejectedValue(new Error('verbose unsupported')),
      subscribeToBlockHeaders: jest.fn().mockResolvedValue({ height: 850_005 })
    }
    jest
      .spyOn(ElectrumClient, 'initClientFromUrl')
      .mockResolvedValue(mockClient as unknown as ElectrumClient)

    const result = await fetchExplorerTransactionFromElectrum(
      txid,
      'ssl://electrum.example.com:50002',
      'bitcoin',
      jest.fn()
    )

    expect(result.txid).toBe(txid)
    expect(result.status).toBeUndefined()
  })
})

describe('fetchExplorerTransactionFromEsplora', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('populates confirmation status and calculates confirmations from tip height', async () => {
    const txid = 'dd'.repeat(32)
    jest.spyOn(Esplora.prototype, 'getTxInfo').mockResolvedValue({
      fee: 250,
      locktime: 0,
      size: 200,
      status: {
        block_hash: 'ee'.repeat(32),
        block_height: 850_000,
        block_time: 1_700_000_000,
        confirmed: true
      },
      txid,
      version: 2,
      vin: [],
      vout: [
        {
          scriptpubkey: Buffer.from(SCRIPT).toString('hex'),
          scriptpubkey_address: ADDRESS,
          value: 50_000
        }
      ],
      weight: 560
    })
    jest.spyOn(Esplora.prototype, 'getTxHex').mockResolvedValue('02000000')
    jest
      .spyOn(Esplora.prototype, 'getLatestBlockHeight')
      .mockResolvedValue(850_002)

    const result = await fetchExplorerTransactionFromEsplora(
      txid,
      'https://esplora.example.com/api',
      jest.fn()
    )

    expect(result.status).toStrictEqual({
      blockHash: 'ee'.repeat(32),
      blockHeight: 850_000,
      blockTime: 1_700_000_000,
      confirmations: 3,
      confirmed: true
    })
  })

  it('reports 0 confirmations for unconfirmed Esplora transactions', async () => {
    const txid = 'ff'.repeat(32)
    jest.spyOn(Esplora.prototype, 'getTxInfo').mockResolvedValue({
      fee: 250,
      locktime: 0,
      size: 200,
      status: { confirmed: false },
      txid,
      version: 2,
      vin: [],
      vout: [],
      weight: 560
    })
    jest.spyOn(Esplora.prototype, 'getTxHex').mockResolvedValue('02000000')
    jest
      .spyOn(Esplora.prototype, 'getLatestBlockHeight')
      .mockResolvedValue(850_002)

    const result = await fetchExplorerTransactionFromEsplora(
      txid,
      'https://esplora.example.com/api',
      jest.fn()
    )

    expect(result.status).toStrictEqual({
      blockHash: undefined,
      blockHeight: undefined,
      blockTime: undefined,
      confirmations: 0,
      confirmed: false
    })
  })
})

describe('fetchExplorerTransactionFromRpc', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('returns confirmation count and derived block height from verbose RPC', async () => {
    const tx = buildSampleTx()
    const txid = tx.getId()
    const blockHash = 'ab'.repeat(32)
    jest.spyOn(BitcoinRpc.prototype, 'getRawTransaction').mockResolvedValue({
      blockhash: blockHash,
      blocktime: 1_700_000_999,
      confirmations: 2,
      hash: txid,
      hex: tx.toHex(),
      locktime: 0,
      size: tx.byteLength(),
      txid,
      version: 2,
      vin: [],
      vout: [],
      vsize: tx.virtualSize(),
      weight: tx.weight()
    })
    jest.spyOn(BitcoinRpc.prototype, 'getBlockCount').mockResolvedValue(850_001)

    const result = await fetchExplorerTransactionFromRpc(
      txid,
      'http://127.0.0.1:8332',
      'bitcoin',
      { password: 'p', username: 'u' },
      jest.fn()
    )

    expect(result.status).toStrictEqual({
      blockHash,
      blockHeight: 850_000,
      blockTime: 1_700_000_999,
      confirmations: 2,
      confirmed: true
    })
  })

  it('falls back to raw hex when verbose RPC fails', async () => {
    const tx = buildSampleTx()
    const txid = tx.getId()
    jest
      .spyOn(BitcoinRpc.prototype, 'getRawTransaction')
      .mockRejectedValue(new Error('rpc error'))
    jest
      .spyOn(BitcoinRpc.prototype, 'getRawTransactionHex')
      .mockResolvedValue(tx.toHex())

    const result = await fetchExplorerTransactionFromRpc(
      txid,
      'http://127.0.0.1:8332',
      'bitcoin',
      undefined,
      jest.fn()
    )

    expect(result.txid).toBe(txid)
    expect(result.status).toBeUndefined()
  })
})

describe('resolveExplorerTxStatus', () => {
  it('returns undefined when neither backend nor enrichment has status', () => {
    expect(
      resolveExplorerTxStatus(undefined, undefined, 850_000)
    ).toBeUndefined()
  })

  it('prefers backend status and computes confirmations from tip height if missing', () => {
    const status = resolveExplorerTxStatus(
      { blockHeight: 850_000, confirmed: true },
      undefined,
      850_009
    )

    expect(status).toStrictEqual({
      blockHash: undefined,
      blockHeight: 850_000,
      blockTime: undefined,
      confirmations: 10,
      confirmed: true
    })
  })

  it('falls back to mempool enrichment status when backend status is absent', () => {
    const status = resolveExplorerTxStatus(
      undefined,
      {
        block_hash: 'aa'.repeat(32),
        block_height: 850_000,
        block_time: 1_700_000_000,
        confirmed: true
      },
      850_005
    )

    expect(status).toStrictEqual({
      blockHash: 'aa'.repeat(32),
      blockHeight: 850_000,
      blockTime: 1_700_000_000,
      confirmations: 6,
      confirmed: true
    })
  })
})
