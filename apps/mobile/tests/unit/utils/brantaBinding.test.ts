import * as bitcoinjs from 'bitcoinjs-lib'

import type {
  BrantaDestination,
  BrantaLookupResult,
  BrantaPayee
} from '@/types/models/Branta'
import {
  bindBrantaResult,
  bitcoinDestination,
  outputBrantaMatch,
  psbtPaysVerifiedPayees,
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

function psbtPaying(...addresses: string[]): string {
  const psbt = new bitcoinjs.Psbt()
  psbt.addInput({ hash: Buffer.alloc(32, 0x11), index: 0 })
  for (const address of addresses) {
    psbt.addOutput({ address, value: 1000n })
  }
  return psbt.toBase64()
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

describe('psbtPaysVerifiedPayees', () => {
  const output = { branta: payee, brantaAddress: ADDRESS }

  it('accepts a PSBT that pays the verified address among others', () => {
    expect(
      psbtPaysVerifiedPayees(
        psbtPaying(OTHER_ADDRESS, ADDRESS),
        [output, {}],
        'bitcoin'
      )
    ).toBe(true)
  })

  it('refuses a PSBT that pays another address', () => {
    expect(
      psbtPaysVerifiedPayees(psbtPaying(OTHER_ADDRESS), [output], 'bitcoin')
    ).toBe(false)
  })

  it('refuses a PSBT that misses one of several verified addresses', () => {
    expect(
      psbtPaysVerifiedPayees(
        psbtPaying(ADDRESS),
        [output, { branta: payee, brantaAddress: OTHER_ADDRESS }],
        'bitcoin'
      )
    ).toBe(false)
  })

  it('refuses what it cannot read', () => {
    expect(psbtPaysVerifiedPayees('not a psbt', [output], 'bitcoin')).toBe(
      false
    )
    expect(
      psbtPaysVerifiedPayees(psbtPaying(ADDRESS), [output], 'signet')
    ).toBe(false)
  })

  it('does not read the PSBT when no payee was verified', () => {
    expect(
      psbtPaysVerifiedPayees('not a psbt', [{}, { branta: payee }], 'bitcoin')
    ).toBe(true)
  })
})
