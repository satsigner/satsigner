import {
  BrantaPaymentException,
  BrantaPaymentExceptionReason
} from '@branta-ops/branta'

import {
  allowBrantaLookup,
  lookupBrantaPayee,
  resetBrantaLookupPermits
} from '@/api/branta'
import { useSettingsStore } from '@/store/settings'
import type { BrantaPayee } from '@/types/models/Branta'

const payee: BrantaPayee = {
  description: 'March invoice',
  logoUrl: 'https://guardrail.branta.pro/logo.png',
  name: 'Acme',
  verifyUrl: 'https://guardrail.branta.pro/v2/verify/abc'
}

const payment = {
  description: 'March invoice',
  platform: 'Acme',
  platformLogoUrl: 'https://guardrail.branta.pro/logo.png'
}

const destination = { type: 'bitcoin_address', value: 'bc1qexample' }

const matched = {
  match: { destinations: [destination], payee },
  notice: null
}

const missed = { match: null, notice: null }

function clientWith(result: {
  matchedDestinations?: unknown[]
  payments?: unknown[]
  status: string
  verifyUrl: string
}) {
  return {
    verify: jest.fn(async () => result)
  }
}

describe('lookupBrantaPayee', () => {
  beforeEach(() => {
    useSettingsStore.setState({
      brantaLookupMode: 'always',
      brantaLookupWarningDismissed: true
    })
    allowBrantaLookup()
  })

  afterEach(() => {
    resetBrantaLookupPermits()
    useSettingsStore.setState({
      brantaLabelSyncEnabled: false,
      brantaLookupMode: 'off',
      brantaLookupWarningDismissed: false
    })
  })

  it('does not contact Branta without a confirmed lookup', async () => {
    resetBrantaLookupPermits()
    const client = clientWith({
      matchedDestinations: [destination],
      payments: [payment],
      status: 'match',
      verifyUrl: payee.verifyUrl
    })

    await expect(
      lookupBrantaPayee('bc1qexample', client)
    ).resolves.toStrictEqual(missed)
    expect(client.verify).not.toHaveBeenCalled()
  })

  it('does not contact Branta while lookup is off', async () => {
    useSettingsStore.setState({ brantaLookupMode: 'off' })
    const client = clientWith({
      matchedDestinations: [destination],
      payments: [payment],
      status: 'match',
      verifyUrl: payee.verifyUrl
    })

    await expect(
      lookupBrantaPayee('bc1qexample', client)
    ).resolves.toStrictEqual(missed)

    expect(client.verify).not.toHaveBeenCalled()
  })

  it('spends the confirmed lookup even while lookup is off', async () => {
    useSettingsStore.setState({ brantaLookupMode: 'off' })
    const client = clientWith({
      matchedDestinations: [destination],
      payments: [payment],
      status: 'match',
      verifyUrl: payee.verifyUrl
    })

    await lookupBrantaPayee('lnbc1example', client)
    useSettingsStore.setState({ brantaLookupMode: 'always' })

    await expect(
      lookupBrantaPayee('lnbc1example', client)
    ).resolves.toStrictEqual(missed)
    expect(client.verify).not.toHaveBeenCalled()
  })

  it('does not call Branta for an empty destination', async () => {
    const client = clientWith({ status: 'unknown', verifyUrl: '' })

    await expect(lookupBrantaPayee('   ', client)).resolves.toStrictEqual(
      missed
    )

    expect(client.verify).not.toHaveBeenCalled()
  })

  it('verifies a scanned QR with the full payload', async () => {
    const qr = 'bitcoin:bc1qexample?branta_id=1&branta_secret=2'
    const client = clientWith({
      matchedDestinations: [destination],
      payments: [payment],
      status: 'match',
      verifyUrl: payee.verifyUrl
    })

    await expect(lookupBrantaPayee(qr, client)).resolves.toStrictEqual(matched)

    expect(client.verify).toHaveBeenCalledWith(
      qr,
      undefined,
      expect.any(AbortSignal)
    )
  })

  it('verifies a pasted bitcoin URI with the full payload', async () => {
    const uri = 'bitcoin:bc1qexample?branta_id=1&branta_secret=2'
    const client = clientWith({
      matchedDestinations: [destination],
      payments: [payment],
      status: 'match',
      verifyUrl: payee.verifyUrl
    })

    await expect(lookupBrantaPayee(uri, client)).resolves.toStrictEqual(matched)

    expect(client.verify).toHaveBeenCalledWith(
      uri,
      undefined,
      expect.any(AbortSignal)
    )
  })

  it('verifies pasted text with the same call', async () => {
    const pasted = 'lnbc1example'
    const client = clientWith({
      matchedDestinations: [destination],
      payments: [payment],
      status: 'match',
      verifyUrl: payee.verifyUrl
    })

    await expect(lookupBrantaPayee(pasted, client)).resolves.toStrictEqual(
      matched
    )

    expect(client.verify).toHaveBeenCalledWith(
      pasted,
      undefined,
      expect.any(AbortSignal)
    )
  })

  it('keeps only the matched destinations this app can pay', async () => {
    const invoice = { type: 'bolt11', value: 'lnbc1example' }
    const client = clientWith({
      matchedDestinations: [
        { ...destination, isEncrypted: false },
        invoice,
        { type: 'usdt_tron', value: 'TExample' },
        { value: 'untyped' },
        { type: 'ark_address', value: '' }
      ],
      payments: [payment],
      status: 'match',
      verifyUrl: payee.verifyUrl
    })

    await expect(
      lookupBrantaPayee('bc1qexample', client)
    ).resolves.toStrictEqual({
      match: { destinations: [destination, invoice], payee },
      notice: null
    })
  })

  it('returns no payee when the destination is unknown', async () => {
    const client = clientWith({ status: 'unknown', verifyUrl: '' })

    await expect(
      lookupBrantaPayee('bc1qexample', client)
    ).resolves.toStrictEqual(missed)
  })

  it('warns when the destination was altered', async () => {
    const client = clientWith({
      status: 'tampered',
      verifyUrl: payee.verifyUrl
    })

    await expect(
      lookupBrantaPayee('bc1qexample', client)
    ).resolves.toStrictEqual({
      match: null,
      notice: 'tampered'
    })
  })

  it('warns when the lookup does not finish', async () => {
    const client = clientWith({
      status: 'incomplete',
      verifyUrl: ''
    })

    await expect(
      lookupBrantaPayee('bc1qexample', client)
    ).resolves.toStrictEqual({
      match: null,
      notice: 'incomplete'
    })
  })

  it('does not treat a failed lookup as unknown', async () => {
    const client = {
      verify: jest.fn(async () => {
        throw new Error('network')
      })
    }

    await expect(
      lookupBrantaPayee('bc1qexample', client)
    ).resolves.toStrictEqual({
      match: null,
      notice: 'incomplete'
    })
  })

  it('does not treat missing crypto as unknown', async () => {
    const client = {
      verify: jest.fn(async () => {
        throw new BrantaPaymentException(
          'crypto',
          BrantaPaymentExceptionReason.CryptoUnavailable
        )
      })
    }

    await expect(
      lookupBrantaPayee('bc1qexample', client)
    ).resolves.toStrictEqual({
      match: null,
      notice: 'unavailable'
    })
  })
})
