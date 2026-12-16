import type { Address } from '@/types/models/Address'
import type { Utxo } from '@/types/models/Utxo'
import {
  buildExposureSweepDraft,
  needsExposureSweepConfirmation
} from '@/utils/exposureSweep'
import { getProjectedMinerFeeSats } from '@/utils/transactionFunding'

jest.mock<typeof import('expo-router')>('expo-router', () => ({
  router: { navigate: jest.fn() }
}))

const ADDR_SOURCE = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'
const ADDR_FRESH = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'
const ADDR_FRESH_P2TR =
  'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr'
const SWEEP_LABEL = 'Sweep exposed key'
const FEE_RATE = 5

type SweepAccount = Parameters<typeof buildExposureSweepDraft>[0]['account']

function makeAddress(address: string, transactions = 0): Address {
  return {
    address,
    keychain: 'external',
    label: '',
    summary: {
      balance: 0,
      satsInMempool: 0,
      transactions,
      utxos: 0
    },
    transactions: [],
    utxos: []
  }
}

function makeUtxo(txid: string, value: number): Utxo {
  return { addressTo: ADDR_SOURCE, keychain: 'external', txid, value, vout: 0 }
}

function buildDraft({
  account = {},
  feeRate = FEE_RATE,
  taprootExposed = false,
  utxos
}: {
  account?: Partial<SweepAccount>
  feeRate?: number | null
  taprootExposed?: boolean
  utxos: Utxo[]
}) {
  return buildExposureSweepDraft({
    account: {
      addresses: [makeAddress(ADDR_SOURCE, 2), makeAddress(ADDR_FRESH)],
      excludedUtxoOutpoints: [],
      transactions: [],
      utxos,
      ...account
    },
    feeRate,
    label: SWEEP_LABEL,
    taprootExposed,
    utxos
  })
}

describe('buildExposureSweepDraft', () => {
  it('reserves the miner fee so the sweep spends exactly its inputs', () => {
    const utxos = [makeUtxo('aa', 100_000), makeUtxo('bb', 50_000)]

    const draft = buildDraft({ utxos })

    expect(draft?.outputs).toHaveLength(1)
    const [output] = draft?.outputs ?? []
    expect(output.to).toBe(ADDR_FRESH)
    expect(draft?.fee).toBeGreaterThan(0)
    expect(output.amount + (draft?.fee ?? 0)).toBe(150_000)
    expect(
      getProjectedMinerFeeSats({
        committedOutputSats: output.amount,
        feeRate: FEE_RATE,
        fundingOutputs: [{ ...output, localId: 'sweep' }],
        inputs: utxos,
        totalInputSats: 150_000
      })
    ).toBe(draft?.fee)
  })

  it('leaves permanently excluded coins out of the sweep', () => {
    const kept = makeUtxo('aa', 100_000)
    const excluded = makeUtxo('bb', 50_000)

    const draft = buildDraft({
      account: { excludedUtxoOutpoints: ['bb:0'] },
      utxos: [kept, excluded]
    })
    expect(draft?.inputs).toStrictEqual([kept])

    expect(
      buildDraft({
        account: { excludedUtxoOutpoints: ['aa:0', 'bb:0'] },
        utxos: [kept, excluded]
      })
    ).toBeUndefined()
  })

  it('sweeps only coins the account still holds, at their current value', () => {
    const held = makeUtxo('aa', 100_000)
    const spent = makeUtxo('bb', 50_000)

    const draft = buildDraft({
      account: { utxos: [held] },
      utxos: [held, spent]
    })
    expect(draft?.inputs).toStrictEqual([held])
    expect((draft?.outputs[0]?.amount ?? 0) + (draft?.fee ?? 0)).toBe(100_000)

    expect(
      buildDraft({ account: { utxos: [] }, utxos: [spent] })
    ).toBeUndefined()
  })

  it('never sends the sweep to the address of an excluded coin', () => {
    const kept = makeUtxo('aa', 100_000)
    const excluded = {
      ...makeUtxo('bb', 50_000),
      addressTo: ADDR_FRESH
    }

    const draft = buildDraft({
      account: { excludedUtxoOutpoints: ['bb:0'] },
      utxos: [kept, excluded]
    })
    expect(draft?.outputs).toHaveLength(0)

    const draftFromEligibleOnly = buildDraft({
      account: { excludedUtxoOutpoints: ['bb:0'], utxos: [kept, excluded] },
      utxos: [kept]
    })
    expect(draftFromEligibleOnly?.inputs).toStrictEqual([kept])
    expect(draftFromEligibleOnly?.outputs).toHaveLength(0)
  })

  it('skips a destination the account already paid, despite a stale summary', () => {
    const draft = buildDraft({
      account: {
        transactions: [
          {
            id: 'cc',
            lockTimeEnabled: false,
            prices: {},
            received: 10_000,
            sent: 0,
            type: 'receive',
            vin: [],
            vout: [{ address: ADDR_FRESH, script: '', value: 10_000 }]
          }
        ]
      },
      utxos: [makeUtxo('aa', 100_000)]
    })

    expect(draft?.outputs).toHaveLength(0)
  })

  it('carries only the inputs when no fresh address is available', () => {
    const draft = buildDraft({
      account: { addresses: [makeAddress(ADDR_SOURCE, 2)] },
      utxos: [makeUtxo('aa', 100_000)]
    })

    expect(draft?.inputs).toHaveLength(1)
    expect(draft?.outputs).toHaveLength(0)
  })

  it('skips Taproot destinations while Taproot counts as exposed', () => {
    const account = {
      addresses: [
        makeAddress(ADDR_SOURCE, 2),
        makeAddress(ADDR_FRESH_P2TR),
        makeAddress(ADDR_FRESH)
      ]
    }
    const utxos = [makeUtxo('aa', 100_000)]

    const defaultDraft = buildDraft({ account, utxos })
    expect(defaultDraft?.outputs[0]?.to).toBe(ADDR_FRESH_P2TR)

    const quantumDraft = buildDraft({ account, taprootExposed: true, utxos })
    expect(quantumDraft?.outputs[0]?.to).toBe(ADDR_FRESH)
  })

  it('leaves the amount open until a fee estimate is known', () => {
    const draft = buildDraft({
      feeRate: null,
      utxos: [makeUtxo('aa', 100_000)]
    })

    expect(draft?.inputs).toHaveLength(1)
    expect(draft?.outputs).toHaveLength(0)
    expect(draft?.feeRate).toBe(0)
  })

  it('carries only the inputs when the fee would leave dust', () => {
    const draft = buildDraft({ utxos: [makeUtxo('aa', 1000)] })

    expect(draft?.inputs).toHaveLength(1)
    expect(draft?.outputs).toHaveLength(0)
  })
})

describe('needsExposureSweepConfirmation', () => {
  it('asks before discarding a draft or linking differently labelled coins', () => {
    expect(
      needsExposureSweepConfirmation({ discardsDraft: false, labels: [] })
    ).toBe(false)
    expect(
      needsExposureSweepConfirmation({ discardsDraft: false, labels: ['a'] })
    ).toBe(false)
    expect(
      needsExposureSweepConfirmation({ discardsDraft: true, labels: [] })
    ).toBe(true)
    expect(
      needsExposureSweepConfirmation({
        discardsDraft: false,
        labels: ['a', 'b']
      })
    ).toBe(true)
  })
})
