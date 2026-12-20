import { MAX_SUPPLY_SATS } from '@/constants/consensus'
import {
  buildReceiveQrUri,
  parseReceiveAmountSats,
  shouldIncludePayjoinInUri
} from '@/utils/receiveQrUri'

describe('shouldIncludePayjoinInUri', () => {
  it('includes payjoin when amount is unset', () => {
    expect(shouldIncludePayjoinInUri({})).toBe(true)
  })

  it('includes payjoin at or above the floor', () => {
    expect(shouldIncludePayjoinInUri({ amountSats: 5000 })).toBe(true)
    expect(shouldIncludePayjoinInUri({ amountSats: 50_000 })).toBe(true)
  })

  it('omits payjoin when amount is below the floor', () => {
    expect(shouldIncludePayjoinInUri({ amountSats: 4999 })).toBe(false)
    expect(shouldIncludePayjoinInUri({ amountSats: 1000 })).toBe(false)
  })
})

describe('buildReceiveQrUri', () => {
  it('prefers a live payjoin session URI and rewrites amount/label', () => {
    const uri = buildReceiveQrUri({
      amountSats: 50_000,
      includeBitcoinPrefix: true,
      includeLabel: true,
      includePayjoin: true,
      label: 'coffee',
      localAddress: 'tb1qabc',
      localAddressQR: 'bitcoin:tb1qabc',
      payjoinEnabled: true,
      payjoinSessionAddress: 'tb1qabc',
      payjoinSessionStatus: 'waiting',
      payjoinSessionUri: 'bitcoin:tb1qabc?pj=https://payjo.in/x'
    })

    expect(uri).toContain('bitcoin:tb1qabc')
    expect(uri).toContain('pj=')
    expect(uri).toContain('amount=')
    expect(uri).toContain('label=coffee')
  })

  it('omits pj= when amount is below the anti-probing floor', () => {
    const uri = buildReceiveQrUri({
      amountSats: 1000,
      includeBitcoinPrefix: true,
      includeLabel: false,
      includePayjoin: true,
      localAddress: 'tb1qabc',
      localAddressQR: 'bitcoin:tb1qabc',
      payjoinEnabled: true,
      payjoinSessionAddress: 'tb1qabc',
      payjoinSessionStatus: 'waiting',
      payjoinSessionUri: 'bitcoin:tb1qabc?pj=https://payjo.in/x'
    })

    expect(uri).toBe('bitcoin:tb1qabc?amount=0.00001')
    expect(uri).not.toContain('pj=')
  })

  it('builds a plain bip21 URI when payjoin is off', () => {
    const uri = buildReceiveQrUri({
      amountSats: 50_000,
      includeBitcoinPrefix: true,
      includeLabel: true,
      includePayjoin: false,
      label: 'tip',
      localAddress: 'tb1qabc',
      localAddressQR: 'bitcoin:tb1qabc',
      payjoinEnabled: true
    })

    expect(uri).toBe('bitcoin:tb1qabc?amount=0.0005&label=tip')
  })

  it('does not fall back to local bip21 when a payjoin URI cannot be rewritten', () => {
    const uri = buildReceiveQrUri({
      amountSats: 12_345,
      includeBitcoinPrefix: true,
      includeLabel: false,
      includePayjoin: true,
      localAddress: 'tb1qabc',
      localAddressQR: 'bitcoin:tb1qabc',
      payjoinEnabled: true,
      payjoinSessionAddress: 'tb1qabc',
      payjoinSessionStatus: 'waiting',
      payjoinSessionUri: 'not-a-payjoin-uri'
    })

    expect(uri).toBe('')
  })

  describe('without the bitcoin prefix', () => {
    it('shows the bare address', () => {
      const uri = buildReceiveQrUri({
        includeBitcoinPrefix: false,
        includeLabel: true,
        includePayjoin: false,
        localAddress: 'tb1qabc',
        localAddressQR: 'bitcoin:tb1qabc',
        payjoinEnabled: false
      })

      expect(uri).toBe('tb1qabc')
    })

    it('drops the amount and label, which need the bitcoin scheme', () => {
      const uri = buildReceiveQrUri({
        amountSats: 50_000,
        includeBitcoinPrefix: false,
        includeLabel: true,
        includePayjoin: false,
        label: 'tip',
        localAddress: 'tb1qabc',
        localAddressQR: 'bitcoin:tb1qabc',
        payjoinEnabled: true
      })

      expect(uri).toBe('tb1qabc')
    })

    it('drops the payjoin parameters of a live session', () => {
      const uri = buildReceiveQrUri({
        amountSats: 50_000,
        includeBitcoinPrefix: false,
        includeLabel: true,
        includePayjoin: true,
        label: 'coffee',
        localAddress: 'tb1qabc',
        localAddressQR: 'bitcoin:tb1qabc',
        payjoinEnabled: true,
        payjoinSessionAddress: 'tb1qabc',
        payjoinSessionStatus: 'waiting',
        payjoinSessionUri: 'bitcoin:tb1qabc?pjos=0&pj=https://payjo.in/x'
      })

      expect(uri).toBe('tb1qabc')
    })

    it('is empty while there is no address yet', () => {
      const uri = buildReceiveQrUri({
        includeBitcoinPrefix: false,
        includeLabel: false,
        includePayjoin: false,
        payjoinEnabled: false
      })

      expect(uri).toBe('')
    })
  })
})

describe('parseReceiveAmountSats', () => {
  it('reads a whole number of sats', () => {
    expect(parseReceiveAmountSats('1000')).toBe(1000)
    expect(parseReceiveAmountSats(' 1000\n')).toBe(1000)
    expect(parseReceiveAmountSats(String(MAX_SUPPLY_SATS))).toBe(
      MAX_SUPPLY_SATS
    )
  })

  it.each([
    '',
    '0',
    '1e3',
    '0x10',
    '0.4',
    '1.5',
    '-5',
    '1,000',
    'Infinity',
    String(MAX_SUPPLY_SATS + 1)
  ])('rejects %p', (text) => {
    expect(parseReceiveAmountSats(text)).toBeUndefined()
  })

  it('never puts an amount in the uri for text it rejects', () => {
    const uri = buildReceiveQrUri({
      amountSats: parseReceiveAmountSats('1e3'),
      includeBitcoinPrefix: true,
      includeLabel: false,
      includePayjoin: false,
      localAddress: 'tb1qabc',
      localAddressQR: 'bitcoin:tb1qabc',
      payjoinEnabled: false
    })

    expect(uri).toBe('bitcoin:tb1qabc')
  })
})
