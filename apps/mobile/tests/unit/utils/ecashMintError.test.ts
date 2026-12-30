import {
  HttpResponseError,
  MintOperationError,
  NetworkError
} from '@cashu/cashu-ts'

import { getMintConnectionErrorReason } from '@/utils/ecashMintError'

const HTML_PAGE = '<!doctype html><html lang=en><title>Example</title></html>'

describe('getMintConnectionErrorReason', () => {
  it('does not show the page of a server that is not a mint', () => {
    expect(
      getMintConnectionErrorReason(new HttpResponseError(HTML_PAGE, 404))
    ).toBe('this address is not a Cashu mint')
  })

  it('does not call a mint with server problems an invalid address', () => {
    expect(
      getMintConnectionErrorReason(new HttpResponseError(HTML_PAGE, 502))
    ).toBe('the mint server reported an error (502)')
  })

  it('keeps the reason given by a mint', () => {
    expect(
      getMintConnectionErrorReason(
        new MintOperationError(20_003, 'Minting is disabled')
      )
    ).toBe('Minting is disabled')
  })

  it('keeps the reason of a failed connection', () => {
    expect(
      getMintConnectionErrorReason(new NetworkError('Network request failed'))
    ).toBe('Network request failed')
  })
})
