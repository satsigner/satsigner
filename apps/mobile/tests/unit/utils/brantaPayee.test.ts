import { BRANTA_PAYEE_NAME_MAX_LENGTH } from '@/constants/branta'
import type { BrantaPayee } from '@/types/models/Branta'
import type { Transaction } from '@/types/models/Transaction'
import {
  attachBrantaPayees,
  labelWithPayeeName,
  paymentHistoryLabel,
  payeesFromOutputs,
  selectTransactionPayee,
  toBrantaPayee
} from '@/utils/brantaPayee'

const payee: BrantaPayee = {
  description: 'March invoice',
  logoUrl: 'https://guardrail.branta.pro/logo.png',
  name: 'Acme',
  parentLogoUrl: 'https://staging.guardrail.branta.pro/parent.png',
  verifyUrl: 'https://guardrail.branta.pro/v2/verify/abc'
}

const ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'
const OTHER_ADDRESS = 'bc1qgw3dzmhnyvcswc9r0v0z0ajtp8ulm4nuyeahwr'

describe('toBrantaPayee', () => {
  it('maps the first payment and trims display fields', () => {
    expect(
      toBrantaPayee({
        payments: [
          {
            description: '  March invoice  ',
            parentPlatform: {
              logoUrl: ' https://staging.guardrail.branta.pro/parent.png '
            },
            platform: ' Acme ',
            platformLogoUrl: ' https://guardrail.branta.pro/logo.png '
          }
        ],
        verifyUrl: ' https://guardrail.branta.pro/v2/verify/abc '
      })
    ).toStrictEqual(payee)
  })

  it('returns null when Branta has no payment', () => {
    expect(
      toBrantaPayee({
        payments: [],
        verifyUrl: 'https://guardrail.branta.pro/v2/verify/abc'
      })
    ).toBeNull()
  })

  it('returns null when the platform name is missing', () => {
    expect(
      toBrantaPayee({
        payments: [
          { platformLogoUrl: 'https://guardrail.branta.pro/logo.png' }
        ],
        verifyUrl: 'https://guardrail.branta.pro/v2/verify/abc'
      })
    ).toBeNull()
  })

  it('drops logos and verify links that are not https on a Branta host', () => {
    expect(
      toBrantaPayee({
        payments: [
          {
            parentPlatform: { logoUrl: 'https://example.com/parent.png' },
            platform: 'Acme',
            platformLogoUrl: 'http://guardrail.branta.pro/logo.png'
          }
        ],
        verifyUrl: 'https://guardrail.branta.pro/v2/verify/abc#k-1=secret'
      })
    ).toStrictEqual({
      description: '',
      logoUrl: '',
      name: 'Acme',
      verifyUrl: 'https://guardrail.branta.pro/v2/verify/abc#k-1=secret'
    })

    expect(
      toBrantaPayee({
        payments: [{ platform: 'Acme' }],
        verifyUrl: 'https://example.com/verify'
      })
    ).toBeNull()
  })

  it('keeps label syntax and hidden characters out of the payee name', () => {
    const result = toBrantaPayee({
      payments: [
        {
          description: 'March‮ecivni\n\tdue',
          platform: 'Acme,Corp #trusted​\u0000'
        }
      ],
      verifyUrl: 'https://guardrail.branta.pro/v2/verify/abc'
    })

    expect(result?.name).toBe('Acme Corp trusted')
    expect(result?.description).toBe('Marchecivni due')
  })

  it('caps the payee name length', () => {
    const result = toBrantaPayee({
      payments: [{ platform: 'A'.repeat(200) }],
      verifyUrl: 'https://guardrail.branta.pro/v2/verify/abc'
    })

    expect(result?.name).toHaveLength(BRANTA_PAYEE_NAME_MAX_LENGTH)
  })

  it('returns null when the name is only label syntax', () => {
    expect(
      toBrantaPayee({
        payments: [{ platform: ' #,​ ' }],
        verifyUrl: 'https://guardrail.branta.pro/v2/verify/abc'
      })
    ).toBeNull()
  })
})

describe('payment history payees', () => {
  const verified = { branta: payee, brantaAddress: ADDRESS, to: ADDRESS }
  const outputs = [
    { ...verified, label: 'Rent' },
    { ...verified, kind: 'change' as const, label: 'Change' },
    { label: '', to: ADDRESS }
  ]

  it('keeps recipient payees and drops change outputs', () => {
    expect(payeesFromOutputs(outputs)).toStrictEqual([payee])
    expect(selectTransactionPayee(outputs)).toStrictEqual(payee)
  })

  it('drops a payee that was not matched at the address being paid', () => {
    const unbound = [
      { ...verified, label: 'Rent', to: OTHER_ADDRESS },
      { branta: payee, label: 'Older draft', to: ADDRESS }
    ]
    expect(payeesFromOutputs(unbound)).toStrictEqual([])
    expect(paymentHistoryLabel(unbound, 'Change', true)).toBe(
      'Rent, Older draft'
    )
  })

  it('leaves labels unchanged unless payee names are enabled', () => {
    expect(paymentHistoryLabel(outputs, 'Change')).toBe('Rent')
    expect(labelWithPayeeName('Rent', 'Acme')).toBe('Rent, Acme')
  })

  it('adds the payee name to the transaction label without duplicating it', () => {
    expect(paymentHistoryLabel(outputs, 'Change', true)).toBe('Rent, Acme')
    expect(
      paymentHistoryLabel([{ ...verified, label: 'Acme' }], 'Change', true)
    ).toBe('Acme')
    expect(labelWithPayeeName('Acme', 'Acme')).toBe('Acme')
  })

  it('uses the payee name when the output has no label', () => {
    expect(
      paymentHistoryLabel([{ ...verified, label: '' }], 'Change', true)
    ).toBe('Acme')
    expect(labelWithPayeeName('', 'Acme')).toBe('Acme')
  })
})

describe('attachBrantaPayees', () => {
  it('attaches a stored payee onto the matching transaction', () => {
    const transactions = [
      { id: 'tx-1', label: '' },
      { id: 'tx-2', label: '' }
    ] as Transaction[]

    const attached = attachBrantaPayees(
      transactions,
      new Map([['tx-1', payee]])
    )

    expect(attached[0]?.branta).toStrictEqual(payee)
    expect(attached[1]?.branta).toBeUndefined()
  })
})
