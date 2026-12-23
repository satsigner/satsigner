import type { Output } from '@/types/models/Output'
import type { Utxo } from '@/types/models/Utxo'
import {
  estimateFundedTransaction,
  getCommittedTransactionOutputSats,
  getFundingMinerFeeSats,
  getMaxSpendableSats,
  getOutputMaxAllowedSats,
  getPaidFeeRate,
  getTransactionRemainingBalance,
  isTransactionUnderfunded,
  shouldDeferUnderfundedWarning
} from '@/utils/transactionFunding'

describe('getTransactionRemainingBalance', () => {
  it('returns inputs minus outputs and fee', () => {
    expect(getTransactionRemainingBalance(100_000, 80_000, 500)).toBe(19_500)
  })
})

describe('isTransactionUnderfunded', () => {
  it('is true when outputs and fee exceed inputs', () => {
    expect(isTransactionUnderfunded(50_000, 49_000, 2000)).toBe(true)
  })

  it('is false when inputs cover outputs and fee', () => {
    expect(isTransactionUnderfunded(50_000, 40_000, 1000)).toBe(false)
  })
})

describe('getOutputMaxAllowedSats', () => {
  it('returns the max this output can be given other outputs', () => {
    expect(
      getOutputMaxAllowedSats({
        minerFeeSats: 1000,
        outputAmountSats: 60_000,
        outputsTotalSats: 120_000,
        totalInputSats: 100_000
      })
    ).toBe(39_000)
  })

  it('never returns a negative max', () => {
    expect(
      getOutputMaxAllowedSats({
        minerFeeSats: 5000,
        outputAmountSats: 20_000,
        outputsTotalSats: 30_000,
        totalInputSats: 10_000
      })
    ).toBe(0)
  })
})

describe('getCommittedTransactionOutputSats', () => {
  it('includes stonewall preview output amounts', () => {
    expect(getCommittedTransactionOutputSats(50_000, [4687, 1000])).toBe(55_687)
  })
})

describe('getFundingMinerFeeSats', () => {
  it('uses the projected fee when no stonewall fee is available', () => {
    expect(
      getFundingMinerFeeSats({
        projectedMinerFeeSats: 1500
      })
    ).toBe(1500)
  })

  it('uses the stonewall fee when privacy selection is active', () => {
    expect(
      getFundingMinerFeeSats({
        projectedMinerFeeSats: 2500,
        stonewallMinerFeeSats: 678
      })
    ).toBe(678)
  })
})

const SEGWIT_ADDRESS = 'tb1qzfrh7avv5d9v2yzx75d7wlqy39mz0quxgfqddy'

function makeSegwitInputs(...values: number[]): Utxo[] {
  return values.map((value, vout) => ({
    addressTo: SEGWIT_ADDRESS,
    keychain: 'external',
    label: '',
    txid: 'aa'.repeat(32),
    value,
    vout
  }))
}

function makeOutput(amount: number): Output {
  return { amount, label: '', localId: '1', to: SEGWIT_ADDRESS }
}

describe('estimateFundedTransaction', () => {
  it('has no fee when there are no inputs', () => {
    expect(
      estimateFundedTransaction({
        feeRate: 2,
        inputs: [],
        outputs: [makeOutput(50_000)]
      })
    ).toMatchObject({ hasChange: false, minerFeeSats: 0 })
  })

  it('counts a change output that is above the dust limit', () => {
    expect(
      estimateFundedTransaction({
        feeRate: 1,
        inputs: makeSegwitInputs(200_000),
        outputs: [makeOutput(50_000)]
      })
    ).toMatchObject({ hasChange: true, minerFeeSats: 141, vsize: 141 })
  })

  it('leaves out change below the dust limit', () => {
    expect(
      estimateFundedTransaction({
        feeRate: 1,
        inputs: makeSegwitInputs(1000),
        outputs: [makeOutput(859)]
      })
    ).toMatchObject({ hasChange: false, minerFeeSats: 110, vsize: 110 })
  })

  it.each([
    [686, false],
    [687, true]
  ])(
    'with %i sats over the payment, change is created: %s',
    (surplusSats, hasChange) => {
      expect(
        estimateFundedTransaction({
          feeRate: 1,
          inputs: makeSegwitInputs(10_000 + surplusSats),
          outputs: [makeOutput(10_000)]
        }).hasChange
      ).toBe(hasChange)
    }
  )

  it('accepts a payment that is only covered without change', () => {
    const inputs = makeSegwitInputs(2000, 2000, 2000, 1314)
    const { minerFeeSats } = estimateFundedTransaction({
      feeRate: 1,
      inputs,
      outputs: [makeOutput(7000)]
    })

    expect(isTransactionUnderfunded(7314, 7000, minerFeeSats)).toBe(false)
  })
})

describe('getMaxSpendableSats', () => {
  it('leaves nothing over when the maximum is spent', () => {
    const inputs = makeSegwitInputs(100_000)
    const maxSats = getMaxSpendableSats({
      feeRate: 3,
      inputs,
      otherOutputs: [makeOutput(20_000)],
      recipientAddress: SEGWIT_ADDRESS
    })
    const { hasChange, minerFeeSats } = estimateFundedTransaction({
      feeRate: 3,
      inputs,
      outputs: [makeOutput(20_000), makeOutput(maxSats)]
    })

    expect(hasChange).toBe(false)
    expect(
      getTransactionRemainingBalance(100_000, 20_000 + maxSats, minerFeeSats)
    ).toBe(0)
  })
})

describe('shouldDeferUnderfundedWarning', () => {
  it('defers while uri auto-select is pending', () => {
    expect(
      shouldDeferUnderfundedWarning({
        defaultAutoSelectAlgorithm: 'privacy',
        inputsCount: 0,
        isAutoSelectPending: true,
        isSelectingUtxos: false,
        outputsCount: 1,
        selectedAlgorithm: 'user'
      })
    ).toBe(true)
  })

  it('does not defer uri auto-select pending once inputs are selected', () => {
    expect(
      shouldDeferUnderfundedWarning({
        defaultAutoSelectAlgorithm: 'privacy',
        inputsCount: 2,
        isAutoSelectPending: true,
        isSelectingUtxos: false,
        outputsCount: 1,
        selectedAlgorithm: 'user'
      })
    ).toBe(false)
  })

  it('defers while utxo selection is running', () => {
    expect(
      shouldDeferUnderfundedWarning({
        defaultAutoSelectAlgorithm: 'privacy',
        inputsCount: 0,
        isAutoSelectPending: false,
        isSelectingUtxos: true,
        outputsCount: 1,
        selectedAlgorithm: 'user'
      })
    ).toBe(true)
  })

  it('defers when outputs exist but auto-select has not populated inputs yet', () => {
    expect(
      shouldDeferUnderfundedWarning({
        defaultAutoSelectAlgorithm: 'privacy',
        inputsCount: 0,
        isAutoSelectPending: false,
        isSelectingUtxos: false,
        outputsCount: 1,
        selectedAlgorithm: 'user'
      })
    ).toBe(true)
  })

  it('does not defer once inputs are selected', () => {
    expect(
      shouldDeferUnderfundedWarning({
        defaultAutoSelectAlgorithm: 'privacy',
        inputsCount: 2,
        isAutoSelectPending: false,
        isSelectingUtxos: false,
        outputsCount: 1,
        selectedAlgorithm: 'privacy'
      })
    ).toBe(false)
  })

  it('does not defer for user mode with no auto-select default', () => {
    expect(
      shouldDeferUnderfundedWarning({
        defaultAutoSelectAlgorithm: 'user',
        inputsCount: 0,
        isAutoSelectPending: false,
        isSelectingUtxos: false,
        outputsCount: 1,
        selectedAlgorithm: 'user'
      })
    ).toBe(false)
  })
})

describe('getPaidFeeRate', () => {
  it('counts a leftover that went to the fee', () => {
    expect(
      getPaidFeeRate({ chosenFeeRate: 1, minerFeeSats: 1188, vsize: 403 })
    ).toBeCloseTo(2.95, 2)
  })

  it('is the chosen rate while the size is unknown', () => {
    expect(
      getPaidFeeRate({ chosenFeeRate: 5, minerFeeSats: 0, vsize: 0 })
    ).toBe(5)
  })
})
