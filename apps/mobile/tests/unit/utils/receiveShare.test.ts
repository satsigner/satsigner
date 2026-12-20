import { getReceiveShareDetails } from '@/utils/receiveShare'

const PAYJOIN_URI = 'bitcoin:tb1qabc?amount=0.0005&pj=https://payjo.in/x'

describe('getReceiveShareDetails', () => {
  it('reports the label, amount and payjoin advertised in the QR', () => {
    expect(
      getReceiveShareDetails({
        amountSats: 50_000,
        includeLabel: true,
        label: '  coffee  ',
        uri: PAYJOIN_URI
      })
    ).toStrictEqual({
      amountSats: 50_000,
      label: 'coffee',
      payjoin: true,
      uri: PAYJOIN_URI
    })
  })

  it('shows only the address for a QR without the bitcoin: prefix', () => {
    expect(
      getReceiveShareDetails({
        amountSats: 50_000,
        includeLabel: true,
        label: 'coffee',
        uri: 'tb1qabc'
      })
    ).toStrictEqual({ payjoin: false, uri: 'tb1qabc' })
  })

  it('omits the label when it is excluded from the QR', () => {
    expect(
      getReceiveShareDetails({
        includeLabel: false,
        label: 'coffee',
        uri: 'bitcoin:tb1qabc'
      }).label
    ).toBeUndefined()
  })

  it('omits a blank label', () => {
    expect(
      getReceiveShareDetails({
        includeLabel: true,
        label: '   ',
        uri: 'bitcoin:tb1qabc'
      }).label
    ).toBeUndefined()
  })

  it('reports no payjoin for a plain address URI', () => {
    expect(
      getReceiveShareDetails({ includeLabel: false, uri: 'bitcoin:tb1qabc' })
    ).toStrictEqual({
      amountSats: undefined,
      label: undefined,
      payjoin: false,
      uri: 'bitcoin:tb1qabc'
    })
  })
})
