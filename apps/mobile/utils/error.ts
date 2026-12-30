import { isRecord } from '@/utils/object'

function toError(error: unknown) {
  return error instanceof Error ? error : new Error(String(error))
}

function getErrorMessage(error: unknown): string {
  // Electrum servers answer with a plain `{ code, message }` object.
  return isRecord(error) && typeof error.message === 'string'
    ? error.message
    : String(error)
}

export { getErrorMessage, toError }
