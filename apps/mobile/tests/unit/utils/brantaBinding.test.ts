import type {
  BrantaDestination,
  BrantaLookupResult,
  BrantaPayee
} from '@/types/models/Branta'
import {
  bindBrantaResult,
  bitcoinDestination,
  outputBrantaMatch,
  verifiedOutputPayee
} from '@/utils/brantaBinding'

const ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'
const OTHER_ADDRESS = 'bc1qgw3dzmhnyvcswc9r0v0z0ajtp8ulm4nuyeahwr'
const BASE58_ADDRESS = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'

const payee: BrantaPayee = {
  description: '',
  logoUrl: '',
  name: 'Acme',
  verifyUrl: 'https://api.branta.pro/v2/verify/abc'
}

function matchOf(...destinations: BrantaDestination[]): BrantaLookupResult {
  return { match: { destinations, payee }, notice: null }
}

describe('bindBrantaResult', () => {
  const verified = { notice: null, payee }
  const mismatch = { notice: 'mismatch', payee: null }

  it('shows the payee when the matched destination is paid', () => {
    expect(
      bindBrantaResult(
        matchOf(bitcoinDestination(ADDRESS)),
        bitcoinDestination(ADDRESS)
      )
    ).toStrictEqual(verified)
  })

  it('accepts any of the matched destinations', () => {
    const result = matchOf(bitcoinDestination(ADDRESS), {
      type: 'bolt11',
      value: 'lnbc1invoice'
    })
    expect(
      bindBrantaResult(result, { type: 'bolt11', value: 'LNBC1INVOICE ' })
    ).toStrictEqual(verified)
  })

  it('warns when another address is paid', () => {
    expect(
      bindBrantaResult(
        matchOf(bitcoinDestination(ADDRESS)),
        bitcoinDestination(OTHER_ADDRESS)
      )
    ).toStrictEqual(mismatch)
  })

  it('warns when the same text is paid as another type', () => {
    expect(
      bindBrantaResult(matchOf({ type: 'bolt11', value: ADDRESS }), {
        type: 'bitcoin_address',
        value: ADDRESS
      })
    ).toStrictEqual(mismatch)
  })

  it('warns when what is paid cannot be verified or nothing payable matched', () => {
    expect(
      bindBrantaResult(matchOf(bitcoinDestination(ADDRESS)), null)
    ).toStrictEqual(mismatch)
    expect(
      bindBrantaResult(matchOf(), bitcoinDestination(ADDRESS))
    ).toStrictEqual(mismatch)
  })

  it('ignores letter case in bech32 but not in base58 addresses', () => {
    expect(
      bindBrantaResult(
        matchOf(bitcoinDestination(ADDRESS)),
        bitcoinDestination(ADDRESS.toUpperCase())
      )
    ).toStrictEqual(verified)
    expect(
      bindBrantaResult(
        matchOf(bitcoinDestination(BASE58_ADDRESS)),
        bitcoinDestination(BASE58_ADDRESS.toLowerCase())
      )
    ).toStrictEqual(mismatch)
  })

  it('keeps the notice of a lookup without a match', () => {
    expect(
      bindBrantaResult(
        { match: null, notice: 'tampered' },
        bitcoinDestination(ADDRESS)
      )
    ).toStrictEqual({ notice: 'tampered', payee: null })
  })
})

describe('verified outputs', () => {
  const output = { branta: payee, brantaAddress: ADDRESS, to: ADDRESS }

  it('keeps the payee of an output that pays the matched address', () => {
    expect(verifiedOutputPayee(output)).toStrictEqual(payee)
    expect(outputBrantaMatch(output)).toStrictEqual({
      destinations: [bitcoinDestination(ADDRESS)],
      payee
    })
  })

  it('drops the payee once the output pays another address', () => {
    expect(verifiedOutputPayee({ ...output, to: OTHER_ADDRESS })).toBeNull()
  })

  it('drops the payee of a draft saved without the matched address', () => {
    const olderDraft = { branta: payee, to: ADDRESS }
    expect(verifiedOutputPayee(olderDraft)).toBeNull()
    expect(outputBrantaMatch(olderDraft)).toBeNull()
  })
})
