import ElectrumClient from '@/api/electrum'
import Esplora from '@/api/esplora'
import { fetchRawTransactions } from '@/services/rawTransactions'
import type { Server } from '@/types/settings/blockchain'

jest.mock<typeof import('@/api/electrum')>('@/api/electrum')
jest.mock<typeof import('@/api/esplora')>('@/api/esplora')

const TXID = 'aa'.repeat(32)
const RAW_TX = '0200'

function server(backend: Server['backend'], url: string): Server {
  return { backend, name: 'Test', network: 'signet', url }
}

describe('fetchRawTransactions', () => {
  it('asks an Esplora server for each transaction', async () => {
    const getTxHex = jest.fn().mockResolvedValue(RAW_TX)
    jest.mocked(Esplora).mockReturnValue({ getTxHex })

    await expect(
      fetchRawTransactions([TXID], server('esplora', 'https://example.com'))
    ).resolves.toStrictEqual([RAW_TX])
    expect(getTxHex).toHaveBeenCalledWith(TXID)
  })

  it('closes the Electrum connection when the request fails', async () => {
    const close = jest.fn()
    jest.mocked(ElectrumClient.initClientFromUrl).mockResolvedValue({
      close,
      getTransactions: jest.fn().mockRejectedValue(new Error('offline'))
    })

    await expect(
      fetchRawTransactions([TXID], server('electrum', 'ssl://example.com:1'))
    ).rejects.toThrow('offline')
    expect(close).toHaveBeenCalledTimes(1)
  })
})
