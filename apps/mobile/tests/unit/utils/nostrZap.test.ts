import { parseZapReceiptFromTags, requestZapInvoice } from '@/utils/nostrZap'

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
