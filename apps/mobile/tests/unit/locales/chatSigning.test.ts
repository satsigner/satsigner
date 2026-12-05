import { t } from '@/locales'

describe('chat signing and request locale keys', () => {
  it.each([
    [
      'nostrIdentity.chat.request.accountCount',
      { count: 1 },
      '1 active account'
    ],
    [
      'nostrIdentity.chat.request.accountCount',
      { count: 3 },
      '3 active accounts'
    ],
    [
      'nostrIdentity.chat.request.draftPsbtCount',
      { count: 1 },
      '1 active draft PSBT'
    ],
    [
      'nostrIdentity.chat.request.draftPsbtCount',
      { count: 2 },
      '2 active draft PSBTs'
    ],
    ['nip46.chat.approve', { count: 1 }, 'Sign'],
    ['nip46.chat.approve', { count: 4 }, 'Sign all 4'],
    ['nip46.chat.title', { count: 1 }, 'Signature request'],
    ['nip46.chat.title', { count: 3 }, '3 signature requests']
  ])('pluralizes %s (%o)', (key, options, expected) => {
    expect(t(key, options)).toBe(expected)
  })

  it('interpolates chat signing and request variables without missing values', () => {
    expect(t('nip46.chat.signer', { name: 'Alice' })).toBe('Signs as Alice')
    expect(t('nip46.summary.kindTitle', { kind: 1 })).toBe('Event of kind 1')
    expect(
      t('nip46.lend.message', { minutes: 10, url: 'bunker://example' })
    ).toContain('10 min')
    expect(t('nip46.lend.sent', { minutes: 10 })).toContain('10 min')
    expect(
      t('nostrIdentity.chat.request.psbtMultisigSummary', {
        collected: 1,
        required: 2,
        total: 3,
        txid: 'abcd…1234'
      })
    ).toBe('abcd…1234 · 1/2 of 3 sigs')
    expect(
      t('nostrIdentity.chat.request.amountFiatOptional', { currency: 'USD' })
    ).toBe('Amount in USD (optional)')
    expect(
      t('nostrIdentity.chat.request.amountFiatRequired', { currency: 'EUR' })
    ).toBe('Amount in EUR')
  })
})
