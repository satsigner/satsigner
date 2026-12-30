import {
  sanitizeNetworkError,
  sanitizeNetworkUrl
} from '@/utils/networkLog/sanitize'

const TXID = 'a'.repeat(64)
const ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
const XPUB =
  'xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8'

// Far above the usual few ms, far below a quadratic regex on a slow machine.
const MAX_SANITIZE_MS = 50

describe('sanitizeNetworkUrl', () => {
  it.each([
    [
      `https://mempool.space/api/tx/${TXID}`,
      'https://mempool.space/api/tx/[redacted]'
    ],
    [
      `https://mempool.space/api/address/${ADDRESS}/txs?after=1`,
      'https://mempool.space/api/address/[redacted]/txs?after=1'
    ],
    [
      `https://guardrail.branta.pro/v2/payments/${ADDRESS}`,
      'https://guardrail.branta.pro/v2/payments/[redacted]'
    ],
    [
      `https://guardrail.branta.pro/v2/verify/bitcoin%3A${ADDRESS}`,
      'https://guardrail.branta.pro/v2/verify/[redacted]'
    ]
  ])('masks address and txid in %s', (url, masked) => {
    expect(sanitizeNetworkUrl(url, 'bitcoinTransactionFetch')).toBe(masked)
  })

  it('keeps block hash and height', () => {
    const url = `https://mempool.space/api/block/${TXID}/txs/25`
    expect(sanitizeNetworkUrl(url, 'bitcoinBlockFetch')).toBe(url)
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

  it.each([
    'access_token',
    'api_key',
    'api-key',
    'authToken',
    'refresh_token',
    'X-Amz-Signature',
    'X-Amz-Security-Token',
    'pwd'
  ])('masks query value of %s', (name) => {
    expect(
      sanitizeNetworkUrl(`https://a.b/c?x=1&${name}=s3cr3t`, 'unknownRequest')
    ).toBe(`https://a.b/c?x=1&${name}=[redacted]`)
  })

  it('keeps query values of harmless names', () => {
    const url = 'https://a.b/c?author=x&limit=1&monkey=2&currency=USD'
    expect(sanitizeNetworkUrl(url, 'unknownRequest')).toBe(url)
  })

  it('masks withdraw link fetched as pay link', () => {
    expect(
      sanitizeNetworkUrl(
        'https://a.b/withdraw/api/v1/lnurl/secret',
        'lightningPayDetailsFetch'
      )
    ).toBe('https://a.b/withdraw/[redacted]')
  })

  it('masks fragment', () => {
    expect(
      sanitizeNetworkUrl(
        'https://payjo.in/MAILBOX#RK1KEY-OH1KEY',
        'payjoinRequestPost'
      )
    ).toBe('https://payjo.in/MAILBOX#[redacted]')
  })

  it.each([
    'https://a.b/?jwt=s3cret',
    'https://a.b/?bearer=s3cret',
    'https://a.b/?privkey=s3cret',
    'https://a.b/?user%5Btoken%5D=s3cret',
    'http://user:pa/s3cret@host/',
    'http://user:pa?s3cret@host/',
    'http://user:pa#s3cret@host/'
  ])('hides secret in %s', (url) => {
    expect(sanitizeNetworkUrl(url, 'unknownRequest')).not.toContain('s3cret')
  })

  it.each(['https://host:8080/@user', 'http://[::1]:3000/img/@me'])(
    'keeps host of %s',
    (url) => {
      expect(sanitizeNetworkUrl(url, 'unknownRequest')).toBe(url)
    }
  )

  it('masks long password with unescaped slash', () => {
    const password = `${'p'.repeat(100)}/${'q'.repeat(100)}`
    expect(
      sanitizeNetworkUrl(`http://user:${password}@host/`, 'unknownRequest')
    ).toBe('http://host/')
  })

  it('masks hostile URL without stalling', () => {
    const url = `https://a.b/${`${'a'.repeat(21)}://:`.repeat(330)}`
    const durations = Array.from({ length: 5 }, () => {
      const start = performance.now()
      sanitizeNetworkUrl(url, 'nostrImageFetch')
      return performance.now() - start
    })
    expect(Math.min(...durations)).toBeLessThan(MAX_SANITIZE_MS)
  })

  it.each([
    ['label + hex', `${'nsec'.repeat(1000)}${'a'.repeat(4000)}z`],
    ['label + spaces', `${'seed'.repeat(500)}${' '.repeat(6000)}z`]
  ])('masks %s without stalling', (_name, text) => {
    const start = performance.now()
    sanitizeNetworkUrl(`https://a.b/${text}.png`, 'nostrImageFetch')
    expect(performance.now() - start).toBeLessThan(MAX_SANITIZE_MS)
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

  it('masks fragment of quoted URL, keeps rest of text', () => {
    expect(
      sanitizeNetworkError(
        'error #5 at https://payjo.in/BOX#RK1KEY now',
        'payjoinRequestPost'
      )
    ).toBe('error #5 at https://payjo.in/BOX#[redacted] now')
  })

  it.each([
    ['txid', TXID],
    ['raw transaction', `02000000${TXID.repeat(3)}`],
    ['segwit address', ADDRESS],
    ['testnet address', 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'],
    ['legacy address', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'],
    ['legacy testnet address', 'mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn'],
    ['extended public key', XPUB]
  ])('masks %s', (_name, value) => {
    expect(
      sanitizeNetworkError(`rejected [${value}]`, 'bitcoinTransactionBroadcast')
    ).toBe('rejected [[redacted]]')
  })

  it.each([
    'bad-txns-inputs-missingorspent',
    'nativeSocketConnectionTimedOut',
    'min relay fee not met, 141 < 1410'
  ])('keeps reason %s', (reason) => {
    expect(sanitizeNetworkError(reason, 'bitcoinTransactionBroadcast')).toBe(
      reason
    )
  })

  it.each(['a', '?', '?token', 'a://', '/withdraw/', 'seed'])(
    'handles huge hostile text of %s fast',
    (part) => {
      const text = part.repeat(500_000)
      const startedAt = performance.now()
      sanitizeNetworkError(text, 'nostrEventPublish')
      sanitizeNetworkUrl(`https://a.b/${text}`, 'nostrImageFetch')
      expect(performance.now() - startedAt).toBeLessThan(1000)
    }
  )
})
