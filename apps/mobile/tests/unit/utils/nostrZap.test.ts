import { NostrZapError } from '@/utils/errors'
import {
  countQualifyingZaps,
  initiateZap,
  isZapAmountInRange,
  parseZapReceiptFromTags,
  requestZapInvoice
} from '@/utils/nostrZap'

import { INVOICE_1000_SATS, INVOICE_AMOUNTLESS } from './bolt11Samples'

const RECEIPT_ID = 'r'.repeat(64)
const ZAPPER = 'a'.repeat(64)
const RECIPIENT = 'b'.repeat(64)
const CREATED_AT = 1_700_000_000
const CALLBACK_URL = 'https://ln.example/callback'

function receiptTags(zapRequest: unknown): string[][] {
  return [
    ['p', RECIPIENT],
    ['description', JSON.stringify(zapRequest)]
  ]
}

function mockFetchJsonOnce(body: unknown) {
  jest.mocked(global.fetch).mockResolvedValueOnce({
    json: () => Promise.resolve(body),
    ok: true
  })
}

describe('isZapAmountInRange', () => {
  it.each([
    [9, false],
    [10, true],
    [100, true],
    [101, false],
    [Number.NaN, false]
  ])('checks %p against 10 to 100 sats', (sats, expected) => {
    expect(isZapAmountInRange(sats, 10, 100)).toBe(expected)
  })

  it('has no upper limit when the note sets none', () => {
    expect(isZapAmountInRange(1_000_000, 10)).toBe(true)
    expect(isZapAmountInRange(1)).toBe(true)
  })
})

describe('countQualifyingZaps', () => {
  it('counts only the zaps inside the range', () => {
    const receipts = [5, 10, 50, 200].map((amountSats, index) => ({
      amountSats,
      direction: 'incoming' as const,
      id: String(index),
      senderPubkey: ZAPPER,
      timestamp: CREATED_AT
    }))

    expect(countQualifyingZaps(receipts, 10, 100)).toBe(2)
    expect(countQualifyingZaps(receipts)).toBe(4)
  })
})

describe('parseZapReceiptFromTags', () => {
  it('reads the zapper, comment and amount from the zap request', () => {
    const receipt = parseZapReceiptFromTags(
      RECEIPT_ID,
      CREATED_AT,
      receiptTags({
        content: 'great post',
        pubkey: ZAPPER,
        tags: [['amount', '21000']]
      }),
      null
    )

    expect(receipt).toMatchObject({
      amountSats: 21,
      comment: 'great post',
      direction: 'incoming',
      id: RECEIPT_ID,
      senderPubkey: ZAPPER
    })
  })

  it('classifies receipts zapped by the profile as outgoing', () => {
    const receipt = parseZapReceiptFromTags(
      RECEIPT_ID,
      CREATED_AT,
      receiptTags({ pubkey: ZAPPER }),
      ZAPPER
    )

    expect(receipt?.direction).toBe('outgoing')
    expect(receipt?.recipientPubkey).toBe(RECIPIENT)
  })

  it('returns null when the zap request has no usable pubkey', () => {
    expect(
      parseZapReceiptFromTags(RECEIPT_ID, CREATED_AT, receiptTags([]), null)
    ).toBeNull()
    expect(
      parseZapReceiptFromTags(
        RECEIPT_ID,
        CREATED_AT,
        receiptTags({ pubkey: 42 }),
        null
      )
    ).toBeNull()
    expect(
      parseZapReceiptFromTags(
        RECEIPT_ID,
        CREATED_AT,
        [['description', 'not json']],
        null
      )
    ).toBeNull()
  })

  it('reads the amount when another zap request tag is malformed', () => {
    const receipt = parseZapReceiptFromTags(
      RECEIPT_ID,
      CREATED_AT,
      receiptTags({
        pubkey: ZAPPER,
        tags: [
          ['relays', 'wss://relay.example', null],
          ['amount', '21000']
        ]
      }),
      null
    )

    expect(receipt?.amountSats).toBe(21)
  })

  it('tolerates malformed optional zap request fields', () => {
    const receipt = parseZapReceiptFromTags(
      RECEIPT_ID,
      CREATED_AT,
      receiptTags({ content: 7, pubkey: ZAPPER, tags: [null] }),
      null
    )

    expect(receipt?.senderPubkey).toBe(ZAPPER)
    expect(receipt?.amountSats).toBe(0)
    expect(receipt?.comment).toBeUndefined()
  })
})

describe('requestZapInvoice', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.spyOn(global, 'fetch').mockImplementation()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  afterAll(() => {
    jest.restoreAllMocks()
  })

  it('returns the invoice from the LNURL callback', async () => {
    mockFetchJsonOnce({ pr: INVOICE_1000_SATS })

    await expect(requestZapInvoice(CALLBACK_URL, 1000, '{}')).resolves.toBe(
      INVOICE_1000_SATS
    )
  })

  it('refuses an invoice for another amount than the zap', async () => {
    mockFetchJsonOnce({ pr: INVOICE_1000_SATS })
    await expect(requestZapInvoice(CALLBACK_URL, 21, '{}')).rejects.toThrow(
      'different amount'
    )

    mockFetchJsonOnce({ pr: INVOICE_AMOUNTLESS })
    await expect(requestZapInvoice(CALLBACK_URL, 21, '{}')).rejects.toThrow(
      'without an amount'
    )
  })

  it('rejects non-https callback URLs', async () => {
    const jsUrl = ['javascript', 'alert(1)'].join(':')
    await expect(requestZapInvoice(jsUrl, 21, '{}')).rejects.toThrow(
      'LNURL must use HTTPS'
    )
    await expect(
      requestZapInvoice('http://ln.example/callback', 21, '{}')
    ).rejects.toThrow('LNURL must use HTTPS')
    await expect(requestZapInvoice('not a url', 21, '{}')).rejects.toThrow(
      'Invalid LNURL URL'
    )
  })

  it('rejects responses without a string invoice', async () => {
    mockFetchJsonOnce({ pr: 42 })
    await expect(requestZapInvoice(CALLBACK_URL, 21, '{}')).rejects.toThrow(
      'No invoice returned from LNURL callback'
    )

    mockFetchJsonOnce(null)
    await expect(requestZapInvoice(CALLBACK_URL, 21, '{}')).rejects.toThrow(
      'No invoice returned from LNURL callback'
    )
  })
})

describe('initiateZap', () => {
  const zap = {
    amountSats: 21,
    recipientLud16: 'alice@ln.example',
    recipientPubkeyHex: RECIPIENT,
    relays: [],
    senderNsec: 'nsec'
  }
  const payDetails = {
    allowsNostr: true,
    callback: CALLBACK_URL,
    maxSendable: 100_000,
    metadata: '[]',
    minSendable: 1000,
    nostrPubkey: ZAPPER,
    tag: 'payRequest'
  }

  beforeEach(() => {
    jest.spyOn(global, 'fetch').mockImplementation()
  })

  afterAll(() => {
    jest.restoreAllMocks()
  })

  it.each([
    [
      { allowsNostr: false },
      "The recipient's Lightning server does not support zaps"
    ],
    [{ minSendable: 50_000 }, 'The recipient does not take zaps under 50 sats'],
    [{ maxSendable: 10_000 }, 'The recipient does not take zaps over 10 sats']
  ])('explains why a zap cannot start: %j', async (details, message) => {
    mockFetchJsonOnce({ ...payDetails, ...details })

    await expect(initiateZap(zap)).rejects.toStrictEqual(
      new NostrZapError(message)
    )
  })
})
