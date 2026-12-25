import {
  sanitizeNetworkError,
  sanitizeNetworkUrl
} from '@/utils/networkLogSanitize'

const TXID = 'a'.repeat(64)

describe('sanitizeNetworkUrl', () => {
  it.each([
    `https://mempool.space/api/tx/${TXID}`,
    'https://mempool.space/api/address/bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq/txs'
  ])('keeps address and txid', (url) => {
    expect(sanitizeNetworkUrl(url, 'bitcoinTransactionFetch')).toBe(url)
  })

  it('masks credentials and secret query values', () => {
    expect(
      sanitizeNetworkUrl(
        'https://user:pw@host:8332/cb?k1=abc&amount=5&token=xyz',
        'unknownRequest'
      )
    ).toBe('https://host:8332/cb?k1=[redacted]&amount=5&token=[redacted]')
  })

  it('masks nostr secret key', () => {
    expect(
      sanitizeNetworkUrl(`https://a.b/nsec1${'q'.repeat(58)}`, 'unknownRequest')
    ).toBe('https://a.b/[redacted]')
  })

  it('masks mint quote id', () => {
    expect(
      sanitizeNetworkUrl(
        'https://mint.example/v1/mint/quote/bolt11/abc-1',
        'ecashMintQuote'
      )
    ).toBe('https://mint.example/v1/mint/quote/bolt11/[redacted]')
  })

  it('keeps only origin of withdraw link', () => {
    expect(
      sanitizeNetworkUrl('https://a.b/lnurlw/secret', 'lightningWithdrawFetch')
    ).toBe('https://a.b/[redacted]')
  })

  it('caps length', () => {
    const url = `https://a.b/${'x/'.repeat(5000)}`
    expect(sanitizeNetworkUrl(url, 'unknownRequest').length).toBeLessThan(2100)
  })
})

describe('sanitizeNetworkError', () => {
  it('masks URLs quoted in message', () => {
    expect(
      sanitizeNetworkError(
        'failed: https://u:p@a.b/lnurlw/secret',
        'lightningWithdrawFetch'
      )
    ).toBe('failed: https://a.b/[redacted]')
  })
})
