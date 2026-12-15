import { TxSchema } from '@/types/models/Blockchain'

const STATUS = {
  block_hash: 'ab'.repeat(32),
  block_height: 334_872,
  block_time: 1_765_000_000,
  confirmed: true
}

describe('tx schema', () => {
  it('parses a coinbase transaction whose input has a null prevout', () => {
    const coinbase = {
      fee: 0,
      locktime: 0,
      size: 200,
      status: STATUS,
      txid: 'cd'.repeat(32),
      version: 2,
      vin: [
        {
          is_coinbase: true,
          prevout: null,
          scriptsig: '03188c05',
          scriptsig_asm: 'OP_PUSHBYTES_3 188c05',
          sequence: 4_294_967_295,
          txid: '0'.repeat(64),
          vout: 4_294_967_295
        }
      ],
      vout: [{ scriptpubkey: `0014${'ef'.repeat(20)}`, value: 312_500_000 }],
      weight: 800
    }

    expect(TxSchema.parse(coinbase).vin[0]?.prevout).toBeNull()
  })
})
