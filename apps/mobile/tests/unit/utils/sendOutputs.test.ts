import { UNDECODABLE_OUTPUT_ADDRESS_PREFIX } from '@/constants/transaction'
import type { Transaction } from '@/types/models/Transaction'
import { getSendOutputs } from '@/utils/sendOutputs'

function makeVout(
  overrides: Partial<Transaction['vout'][number]>
): Transaction['vout'][number] {
  return {
    address: 'bc1qrecipient000000000000000000000000000000',
    label: '',
    script: '',
    value: 50_000,
    ...overrides
  }
}

describe('getSendOutputs', () => {
  const ownReceive = 'bc1qownreceive0000000000000000000000000000'
  const ownChange = 'bc1qownchange00000000000000000000000000000'
  const ownDecoy = 'bc1qowndecoy000000000000000000000000000000'
  const recipientA = 'bc1qrecipienta0000000000000000000000000000'
  const recipientB = 'bc1qrecipientb0000000000000000000000000000'

  const ownAddresses = new Set([ownReceive, ownChange, ownDecoy])
  const internalAddresses = new Set([ownChange])

  it('returns empty array for empty vout', () => {
    expect(getSendOutputs([], ownAddresses, internalAddresses)).toStrictEqual(
      []
    )
  })

  it('filters out internal change outputs and returns the full recipient address', () => {
    const vout = [
      makeVout({ address: recipientA, label: 'Alice', value: 25_000 }),
      makeVout({ address: ownChange, label: '', value: 74_500 })
    ]

    expect(getSendOutputs(vout, ownAddresses, internalAddresses)).toStrictEqual(
      [
        {
          address: recipientA,
          amount: 25_000,
          isSelfSend: false,
          label: 'Alice',
          voutIndex: 0
        }
      ]
    )
  })

  it('filters out change outputs marked by kind or change label', () => {
    const vout = [
      makeVout({
        address: 'bc1qfreshchange000000000000000000000000000',
        kind: 'change',
        label: 'Change',
        value: 30_000
      }),
      makeVout({ address: recipientA, label: 'Bob', value: 70_000 })
    ]

    expect(getSendOutputs(vout, ownAddresses, internalAddresses)).toStrictEqual(
      [
        {
          address: recipientA,
          amount: 70_000,
          isSelfSend: false,
          label: 'Bob',
          voutIndex: 1
        }
      ]
    )
  })

  it('returns all recipient outputs for batch sends', () => {
    const vout = [
      makeVout({ address: recipientA, label: 'Alice', value: 10_000 }),
      makeVout({ address: ownChange, kind: 'change', value: 60_000 }),
      makeVout({ address: recipientB, label: 'Bob', value: 20_000 })
    ]

    expect(getSendOutputs(vout, ownAddresses, internalAddresses)).toStrictEqual(
      [
        {
          address: recipientA,
          amount: 10_000,
          isSelfSend: false,
          label: 'Alice',
          voutIndex: 0
        },
        {
          address: recipientB,
          amount: 20_000,
          isSelfSend: false,
          label: 'Bob',
          voutIndex: 2
        }
      ]
    )
  })

  it('keeps self-send outputs and marks them as self-send', () => {
    const vout = [
      makeVout({ address: ownReceive, label: 'Consolidation', value: 99_000 })
    ]

    expect(getSendOutputs(vout, ownAddresses, internalAddresses)).toStrictEqual(
      [
        {
          address: ownReceive,
          amount: 99_000,
          isSelfSend: true,
          label: 'Consolidation',
          voutIndex: 0
        }
      ]
    )
  })

  it('filters out stonewall fake-mix and change outputs, leaving only the recipient', () => {
    const vout = [
      makeVout({ address: recipientA, label: 'Merchant', value: 50_000 }),
      makeVout({
        address: ownDecoy,
        kind: 'fakeMix',
        label: 'Merchant',
        value: 50_000
      }),
      makeVout({ address: ownChange, kind: 'change', value: 12_000 }),
      makeVout({
        address: 'bc1qchange20000000000000000000000000000000',
        kind: 'change',
        value: 8000
      })
    ]

    expect(getSendOutputs(vout, ownAddresses, internalAddresses)).toStrictEqual(
      [
        {
          address: recipientA,
          amount: 50_000,
          isSelfSend: false,
          label: 'Merchant',
          voutIndex: 0
        }
      ]
    )
  })

  it('falls back to all valid outputs when every output is internal change', () => {
    const vout = [makeVout({ address: ownChange, value: 40_000 })]

    expect(getSendOutputs(vout, ownAddresses, internalAddresses)).toStrictEqual(
      [
        {
          address: ownChange,
          amount: 40_000,
          isSelfSend: false,
          label: '',
          voutIndex: 0
        }
      ]
    )
  })

  it('skips empty and undecodable output addresses', () => {
    const vout = [
      makeVout({ address: '', value: 0 }),
      makeVout({
        address: `${UNDECODABLE_OUTPUT_ADDRESS_PREFIX} 2`,
        value: 0
      }),
      makeVout({ address: recipientA, label: 'Payment', value: 15_000 })
    ]

    expect(getSendOutputs(vout, ownAddresses, internalAddresses)).toStrictEqual(
      [
        {
          address: recipientA,
          amount: 15_000,
          isSelfSend: false,
          label: 'Payment',
          voutIndex: 2
        }
      ]
    )
  })
})
