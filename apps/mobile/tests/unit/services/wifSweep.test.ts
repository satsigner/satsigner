import ElectrumClient from '@/api/electrum'
import { ElectrumUtxosRefusedError } from '@/api/electrumRefusal'
import Esplora from '@/api/esplora'
import { discoverSweepUtxos, scanSweepKey } from '@/services/wifSweep'
import type { Server } from '@/types/settings/blockchain'
import { deriveSweepCandidateAddresses } from '@/utils/wifSweep'

jest.mock<typeof import('@/api/electrum')>('@/api/electrum', () => ({
  __esModule: true,
  default: { initClientFromUrl: jest.fn() }
}))

jest.mock<typeof import('@/api/esplora')>('@/api/esplora', () => ({
  __esModule: true,
  default: jest.fn()
}))

// The example key of the Bitcoin Wiki WIF page
// (https://en.bitcoin.it/wiki/Wallet_import_format).
const PRIVATE_KEY_HEX =
  '0c28fca386c7a227600b2fe50b7cae11ec86d3bf1fbe471be89827e19d72aa1d'
const P2PKH_TXID = 'aa'.repeat(32)
const P2WPKH_TXID = 'bb'.repeat(32)
const P2PKH_RAW_TX = 'p2pkh-raw-tx'

const [P2PKH, , P2WPKH] = deriveSweepCandidateAddresses(
  PRIVATE_KEY_HEX,
  true,
  'bitcoin'
)

function server(backend: Server['backend']): Server {
  return { backend, name: 'test', network: 'bitcoin', url: 'test://server' }
}

const EXPECTED_UTXOS = [
  {
    address: P2PKH.address,
    outputScript: P2PKH.outputScript,
    rawTxHex: P2PKH_RAW_TX,
    redeemScript: undefined,
    scriptType: 'P2PKH',
    txid: P2PKH_TXID,
    value: 1000,
    vout: 0
  },
  {
    address: P2WPKH.address,
    outputScript: P2WPKH.outputScript,
    rawTxHex: undefined,
    redeemScript: undefined,
    scriptType: 'P2WPKH',
    txid: P2WPKH_TXID,
    value: 2000,
    vout: 1
  }
]

describe('discoverSweepUtxos', () => {
  it('finds UTXOs on every script type through Esplora', async () => {
    const getTxHex = jest.fn().mockResolvedValue(P2PKH_RAW_TX)
    const getAddressUtxos = jest.fn((address: string) => {
      if (address === P2PKH.address) {
        return Promise.resolve([{ txid: P2PKH_TXID, value: 1000, vout: 0 }])
      }
      if (address === P2WPKH.address) {
        return Promise.resolve([{ txid: P2WPKH_TXID, value: 2000, vout: 1 }])
      }
      return Promise.resolve([])
    })
    jest.mocked(Esplora).mockReturnValue({ getAddressUtxos, getTxHex })

    const utxos = await discoverSweepUtxos({
      compressed: true,
      network: 'bitcoin',
      privateKeyHex: PRIVATE_KEY_HEX,
      server: server('esplora')
    })

    expect(getAddressUtxos).toHaveBeenCalledTimes(4)
    expect(getTxHex).toHaveBeenCalledWith(P2PKH_TXID)
    expect(getTxHex).toHaveBeenCalledTimes(1)
    expect(utxos).toStrictEqual(EXPECTED_UTXOS)
  })

  it('finds UTXOs on every script type through Electrum and closes it', async () => {
    const client = {
      close: jest.fn(),
      getAddressUtxos: jest.fn((address: string) => {
        if (address === P2PKH.address) {
          return Promise.resolve([
            { height: 1, tx_hash: P2PKH_TXID, tx_pos: 0, value: 1000 }
          ])
        }
        if (address === P2WPKH.address) {
          return Promise.resolve([
            { height: 1, tx_hash: P2WPKH_TXID, tx_pos: 1, value: 2000 }
          ])
        }
        return Promise.resolve([])
      }),
      getTransactions: jest.fn().mockResolvedValue([P2PKH_RAW_TX])
    }
    jest.mocked(ElectrumClient.initClientFromUrl).mockResolvedValue(client)

    const utxos = await discoverSweepUtxos({
      compressed: true,
      network: 'bitcoin',
      privateKeyHex: PRIVATE_KEY_HEX,
      server: server('electrum')
    })

    expect(client.getTransactions).toHaveBeenCalledWith([P2PKH_TXID])
    expect(client.close).toHaveBeenCalledTimes(1)
    expect(utxos).toStrictEqual(EXPECTED_UTXOS)
  })

  it('rejects a backend that cannot look up addresses', async () => {
    await expect(
      discoverSweepUtxos({
        compressed: true,
        network: 'bitcoin',
        privateKeyHex: PRIVATE_KEY_HEX,
        server: server('rpc')
      })
    ).rejects.toThrow('Electrum or Esplora')
  })
})

describe('scanSweepKey', () => {
  it('ties the UTXOs found to the key, its compression and the server', async () => {
    jest.mocked(Esplora).mockReturnValue({
      getAddressUtxos: jest.fn().mockResolvedValue([]),
      getTxHex: jest.fn()
    })

    await expect(
      scanSweepKey({
        compressed: false,
        network: 'bitcoin',
        privateKeyHex: PRIVATE_KEY_HEX,
        server: server('esplora')
      })
    ).resolves.toStrictEqual({
      compressed: false,
      error: '',
      privateKeyHex: PRIVATE_KEY_HEX,
      serverUrl: 'test://server',
      utxos: []
    })
  })

  it('turns a failed lookup into an error for that key', async () => {
    const scan = await scanSweepKey({
      compressed: true,
      network: 'bitcoin',
      privateKeyHex: PRIVATE_KEY_HEX,
      server: server('rpc')
    })

    expect(scan).toMatchObject({
      compressed: true,
      privateKeyHex: PRIVATE_KEY_HEX,
      serverUrl: 'test://server',
      utxos: []
    })
    expect(scan.error).toContain('Electrum or Esplora')
  })

  it('names the server that refused and what to do about it', async () => {
    jest.mocked(ElectrumClient.initClientFromUrl).mockResolvedValue({
      close: jest.fn(),
      getAddressUtxos: jest
        .fn()
        .mockRejectedValue(
          new ElectrumUtxosRefusedError('electrum.example.com', { code: 1 })
        )
    })

    const scan = await scanSweepKey({
      compressed: true,
      network: 'bitcoin',
      privateKeyHex: PRIVATE_KEY_HEX,
      server: server('electrum')
    })

    expect(scan.error).toBe(
      "electrum.example.com can't list the coins of this address. Choose another server in Settings."
    )
  })
})
