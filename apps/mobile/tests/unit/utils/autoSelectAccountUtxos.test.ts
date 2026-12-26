import type { Account } from '@/types/models/Account'
import type { Utxo } from '@/types/models/Utxo'
import { autoSelectUtxos } from '@/utils/contentProcessor'
import { estimateTransactionSize } from '@/utils/transaction'
import { sumUtxoValues } from '@/utils/utxo'

const FEE_RATE = 1
const TAPROOT_ADDRESS =
  'tb1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqp3mvzv'

function createUtxos(values: number[]): Utxo[] {
  return values.map((value, index) => ({
    addressTo: `tb1q${index.toString().padStart(38, '0')}`,
    keychain: 'external' as const,
    label: '',
    txid: index.toString(16).padStart(64, '0'),
    value,
    vout: 0
  }))
}

const utxos = createUtxos([
  8100, 9300, 10_060, 10_200, 11_000, 12_400, 15_700, 21_000, 34_000, 55_000
])

const account: Partial<Account> = {
  excludedUtxoOutpoints: [],
  policyType: 'singlesig',
  utxos
}

function missingSats(amountSats: number) {
  const inputs: Utxo[] = []
  autoSelectUtxos(
    account as Account,
    { address: TAPROOT_ADDRESS, amountSats },
    FEE_RATE,
    { addInput: (utxo) => inputs.push(utxo) }
  )
  const output = {
    amount: amountSats,
    label: '',
    localId: '',
    to: TAPROOT_ADDRESS
  }
  const { vsize } = estimateTransactionSize(inputs, [output])
  return Math.max(0, amountSats + vsize * FEE_RATE - sumUtxoValues(inputs))
}

describe('autoSelectUtxos', () => {
  it('picks enough coins for the size of a Taproot output', () => {
    const amounts = Array.from({ length: 400 }, (_, i) => 8000 + i * 317)
    const short = amounts.filter((amount) => missingSats(amount) > 0)
    expect(short).toStrictEqual([])
  })
})
