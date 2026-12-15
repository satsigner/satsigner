import { detectContentByContext } from '@/utils/contentDetector'
import { resolveDashboardScanHref } from '@/utils/dashboardScan'

import {
  addresses,
  bip321Uris,
  cashuTokens,
  lightningInvoices,
  lnurls
} from './bip321Samples'

const baseTargets = {
  activeEcashAccountId: null,
  activeNostrNpub: null,
  arkAccountIds: [],
  bitcoinAccountIds: [],
  hasEcashAccounts: false,
  lightningConfigured: false
}

describe('detectContentByContext - all context', () => {
  it('detects bitcoin address, lightning invoice, and cashu token', () => {
    expect(detectContentByContext(addresses.mainnet.p2wpkh, 'all').type).toBe(
      'bitcoin_address'
    )
    expect(
      detectContentByContext(lightningInvoices.mainnet.basic, 'all').type
    ).toBe('lightning_invoice')
    expect(detectContentByContext(cashuTokens.valid.v4, 'all').type).toBe(
      'ecash_token'
    )
    expect(detectContentByContext(lnurls.valid.pay, 'all').type).toBe('lnurl')
    expect(
      detectContentByContext(bip321Uris.valid.withAmount, 'all').type
    ).toBe('bitcoin_uri')
  })
})

describe('resolveDashboardScanHref', () => {
  it('routes bitcoin address to single account or account list', () => {
    const content = detectContentByContext(addresses.mainnet.p2wpkh, 'all')
    expect(
      resolveDashboardScanHref(content, {
        ...baseTargets,
        bitcoinAccountIds: ['btc-1']
      })
    ).toStrictEqual({
      params: { id: 'btc-1' },
      pathname: '/signer/bitcoin/account/[id]'
    })
    expect(
      resolveDashboardScanHref(content, {
        ...baseTargets,
        bitcoinAccountIds: ['btc-1', 'btc-2']
      })
    ).toBe('/signer/bitcoin/accountList')
  })

  it('routes lightning invoice based on configured layers', () => {
    const content = detectContentByContext(
      lightningInvoices.mainnet.basic,
      'all'
    )
    expect(
      resolveDashboardScanHref(content, {
        ...baseTargets,
        lightningConfigured: true
      })
    ).toStrictEqual({
      params: {
        invoice: content.cleaned,
        type: 'lightning_invoice'
      },
      pathname: '/signer/lightning/pay'
    })
    expect(
      resolveDashboardScanHref(content, {
        ...baseTargets,
        arkAccountIds: ['ark-1']
      })
    ).toStrictEqual({
      params: { id: 'ark-1' },
      pathname: '/signer/ark/account/[id]/send'
    })
    expect(
      resolveDashboardScanHref(content, {
        ...baseTargets,
        hasEcashAccounts: true
      })
    ).toStrictEqual({
      params: {
        invoice: content.cleaned,
        type: 'lightning_invoice'
      },
      pathname: '/signer/ecash/send'
    })
  })

  it('routes cashu token to ecash receive', () => {
    const content = detectContentByContext(cashuTokens.valid.v4, 'all')
    expect(resolveDashboardScanHref(content, baseTargets)).toStrictEqual({
      params: { token: content.cleaned },
      pathname: '/signer/ecash/receive'
    })
  })

  it('returns null for invalid content', () => {
    const content = detectContentByContext('not-valid-anything', 'all')
    expect(resolveDashboardScanHref(content, baseTargets)).toBeNull()
  })
})
