import {
  electrumRefusalText,
  ElectrumUtxosRefusedError,
  toUtxoRequestError
} from '@/api/electrumRefusal'

const SERVER = 'electrum.example.com'

describe('electrum refusals', () => {
  it('treats any answer that is not an Error as a refusal', () => {
    for (const answer of [{ code: 1, message: 'Too many' }, 'Too many']) {
      expect(toUtxoRequestError(answer, SERVER)).toBeInstanceOf(
        ElectrumUtxosRefusedError
      )
    }
  })

  it('keeps a connection failure as it is', () => {
    const failure = new Error('close connect')

    expect(toUtxoRequestError(failure, SERVER)).toBe(failure)
  })

  it('tells the user to choose another server only for a refusal', () => {
    expect(
      electrumRefusalText(new ElectrumUtxosRefusedError(SERVER, { code: 1 }))
    ).toBe(
      "electrum.example.com can't list the coins of this address. Choose another server in Settings."
    )
    expect(electrumRefusalText(new Error('timeout'))).toBeUndefined()
    expect(electrumRefusalText(null)).toBeUndefined()
  })
})
