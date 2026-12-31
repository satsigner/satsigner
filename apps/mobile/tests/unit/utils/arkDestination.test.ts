import { decode } from 'bitcoin-decoder'

import {
  arkBrantaDestination,
  parseArkDestination
} from '@/utils/arkDestination'
import { bindBrantaResult } from '@/utils/brantaBinding'

jest.mock<typeof import('bitcoin-decoder')>('bitcoin-decoder', () => ({
  decode: jest.fn()
}))

const decodeMock = jest.mocked(decode)

function mockDecoded(
  type: string,
  value: string,
  metadata?: { amount?: number; description?: string }
) {
  decodeMock.mockResolvedValue({
    destination: { type, value },
    kind: 'payment',
    metadata,
    valid: true
  } as Awaited<ReturnType<typeof decode>>)
}

describe('arkBrantaDestination', () => {
  it('names the destination each payment kind sends to', () => {
    expect(
      arkBrantaDestination({ address: 'ark1qxyz', kind: 'arkoor' })
    ).toStrictEqual({ type: 'ark_address', value: 'ark1qxyz' })
    expect(
      arkBrantaDestination({ invoice: 'lnbc1invoice', kind: 'bolt11' })
    ).toStrictEqual({ type: 'bolt11', value: 'lnbc1invoice' })
    expect(
      arkBrantaDestination({ address: 'bc1qaddress', kind: 'onchain' })
    ).toStrictEqual({ type: 'bitcoin_address', value: 'bc1qaddress' })
  })

  it('has nothing to verify for a Lightning address or LNURL', () => {
    expect(
      arkBrantaDestination({ address: 'shop@example.com', kind: 'lnaddress' })
    ).toBeNull()
    expect(
      arkBrantaDestination({ kind: 'lnurl', lnurl: 'lnurl1example' })
    ).toBeNull()
  })

  it('hides a payee verified on-chain when the invoice is what gets paid', async () => {
    mockDecoded('bolt11', 'lnbc1other')
    const parsed = await parseArkDestination('bitcoin:bc1qverified')
    const result = {
      match: {
        destinations: [
          { type: 'bitcoin_address' as const, value: 'bc1qverified' }
        ],
        payee: {
          description: '',
          logoUrl: '',
          name: 'Acme',
          verifyUrl: 'https://api.branta.pro/v2/verify/abc'
        }
      },
      notice: null
    }

    expect(
      parsed.ok && bindBrantaResult(result, arkBrantaDestination(parsed.draft))
    ).toStrictEqual({ notice: 'mismatch', payee: null })
  })
})

describe('parseArkDestination', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('rejects empty input without calling the decoder', async () => {
    await expect(parseArkDestination('')).resolves.toStrictEqual({
      ok: false,
      reason: 'invalid'
    })
    await expect(parseArkDestination('   ')).resolves.toStrictEqual({
      ok: false,
      reason: 'invalid'
    })
    expect(decodeMock).not.toHaveBeenCalled()
  })

  it('rejects input the decoder marks invalid', async () => {
    decodeMock.mockResolvedValue({ valid: false } as Awaited<
      ReturnType<typeof decode>
    >)
    await expect(parseArkDestination('garbage')).resolves.toStrictEqual({
      ok: false,
      reason: 'invalid'
    })
  })

  it('reports valid non-payment decodes (nostr, psbt, key, transaction) as unsupported', async () => {
    decodeMock.mockResolvedValue({ kind: 'nostr', valid: true } as Awaited<
      ReturnType<typeof decode>
    >)
    await expect(parseArkDestination('npub1xyz')).resolves.toStrictEqual({
      ok: false,
      reason: 'unsupported'
    })
  })

  it('classifies an ark address as arkoor', async () => {
    mockDecoded('ark-address', 'ark1qxyz')
    await expect(parseArkDestination('ark1qxyz')).resolves.toStrictEqual({
      draft: {
        address: 'ark1qxyz',
        kind: 'arkoor',
        requestedAmountSats: undefined
      },
      ok: true
    })
  })

  it('classifies a bolt11 invoice and forwards amount and description', async () => {
    mockDecoded('bolt11', 'lnbc1invoice', {
      amount: 2100,
      description: 'coffee'
    })
    await expect(parseArkDestination('lnbc1invoice')).resolves.toStrictEqual({
      draft: {
        amountSatsFromInvoice: 2100,
        description: 'coffee',
        invoice: 'lnbc1invoice',
        kind: 'bolt11'
      },
      ok: true
    })
  })

  it('classifies an amountless bolt11 invoice without a pre-filled amount', async () => {
    mockDecoded('bolt11', 'lnbc1amountless')
    await expect(parseArkDestination('lnbc1amountless')).resolves.toStrictEqual(
      {
        draft: {
          amountSatsFromInvoice: undefined,
          description: undefined,
          invoice: 'lnbc1amountless',
          kind: 'bolt11'
        },
        ok: true
      }
    )
  })

  it('classifies a lightning address', async () => {
    mockDecoded('lnaddress', 'user@ln.example')
    await expect(parseArkDestination('user@ln.example')).resolves.toStrictEqual(
      {
        draft: { address: 'user@ln.example', kind: 'lnaddress' },
        ok: true
      }
    )
  })

  it('classifies an LNURL', async () => {
    mockDecoded('lnurl', 'lnurl1encoded')
    await expect(parseArkDestination('lnurl1encoded')).resolves.toStrictEqual({
      draft: { kind: 'lnurl', lnurl: 'lnurl1encoded' },
      ok: true
    })
  })

  it('classifies a bitcoin address as onchain', async () => {
    mockDecoded('bitcoin-address', 'tb1qaddress')
    await expect(parseArkDestination('tb1qaddress')).resolves.toStrictEqual({
      draft: {
        address: 'tb1qaddress',
        kind: 'onchain',
        requestedAmountSats: undefined
      },
      ok: true
    })
  })

  it('keeps the amount a payment link asks for', async () => {
    mockDecoded('bitcoin-address', 'tb1qaddress', { amount: 12_000 })
    await expect(
      parseArkDestination('bitcoin:tb1qaddress?amount=0.00012')
    ).resolves.toStrictEqual({
      draft: {
        address: 'tb1qaddress',
        kind: 'onchain',
        requestedAmountSats: 12_000
      },
      ok: true
    })

    mockDecoded('ark-address', 'ark1qxyz', { amount: 12_000 })
    await expect(
      parseArkDestination('bitcoin:?ark=ark1qxyz&amount=0.00012')
    ).resolves.toMatchObject({ draft: { requestedAmountSats: 12_000 } })
  })

  it('reports unknown destination types as unsupported', async () => {
    mockDecoded('silent-payment', 'sp1qsomething')
    await expect(parseArkDestination('sp1qsomething')).resolves.toStrictEqual({
      ok: false,
      reason: 'unsupported'
    })
  })
})
