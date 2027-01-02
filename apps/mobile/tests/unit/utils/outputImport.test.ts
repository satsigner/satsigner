import { getImportedOutputsError } from '@/utils/outputImport'
import { parseTXOutputs } from '@/utils/parse'

const SIGNET_ADDRESS = 'tb1qzfrh7avv5d9v2yzx75d7wlqy39mz0quxgfqddy'
const MAINNET_ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'

function getErrorKey(text: string) {
  const error = getImportedOutputsError(parseTXOutputs(text), 'signet')
  return error && 'key' in error ? error.key : error
}

describe('getImportedOutputsError', () => {
  it('accepts addresses of the network with whole amounts', () => {
    expect(
      getErrorKey(
        `${SIGNET_ADDRESS}?amount=5000&label="rent",${SIGNET_ADDRESS}`
      )
    ).toBeUndefined()
  })

  it.each(['Preview of outputs will appear here...', MAINNET_ADDRESS])(
    'rejects "%s" as an address',
    (text) => {
      expect(getErrorKey(text)).toBe('transaction.preview.invalidAddressFormat')
    }
  )

  it.each(['abc', '-5', '1000.5', '545'])(
    'rejects an amount of %s',
    (amount) => {
      expect(getErrorKey(`${SIGNET_ADDRESS}?amount=${amount}`)).toBe(
        'transaction.error.importedAmountInvalid'
      )
    }
  )
})
