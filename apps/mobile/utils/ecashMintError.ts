import { HttpResponseError, MintOperationError } from '@cashu/cashu-ts'

import { HTTP_SERVER_ERROR_RANGE_START } from '@/constants/http'
import { t } from '@/locales'
import { toError } from '@/utils/error'

/**
 * Reason a mint could not be connected. The message of an HTTP error is the
 * whole body of the response, which is a web page when the URL is not a mint.
 */
export function getMintConnectionErrorReason(error: unknown): string {
  if (
    !(error instanceof HttpResponseError) ||
    error instanceof MintOperationError
  ) {
    return toError(error).message
  }
  if (error.status >= HTTP_SERVER_ERROR_RANGE_START) {
    return t('ecash.error.mintServerError', { status: error.status })
  }
  return t('ecash.error.notAMint')
}
