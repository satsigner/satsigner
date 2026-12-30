const RECEIVER_REFUSAL_MESSAGE = 'ReceiverPersistedError.Storage'

function isMailboxExpiredError(message: string): boolean {
  const lower = message.toLowerCase()
  if (lower.includes('session expired')) {
    return true
  }
  if (!lower.includes('expired')) {
    return false
  }
  return (
    lower.includes('protocol error') ||
    lower.includes('createrequesterror') ||
    lower.includes('expired(time')
  )
}

function isAlreadyHasProposalError(message: string): boolean {
  const lower = message.toLowerCase()
  return (
    lower.includes('already has a proposal') ||
    lower.includes('already has unchecked proposal') ||
    lower.includes('finalize instead of polling')
  )
}

function isMissingPaymentError(message: string): boolean {
  return message.toLowerCase().includes('missing payment')
}

/**
 * The bindings report every refused receiver step with the same message and
 * keep the reason, such as "Missing payment.", in `inner`.
 */
function withReceiverRefusalReason(error: Error): Error {
  if (
    error.message !== RECEIVER_REFUSAL_MESSAGE ||
    !('inner' in error) ||
    !Array.isArray(error.inner) ||
    error.inner.length === 0
  ) {
    return error
  }
  return new Error(`${error.message}: ${String(error.inner[0])}`)
}

/**
 * Errors that no amount of re-polling or re-finalizing can fix: the session
 * stays in `error` and the user must start a new receive.
 */
function isTerminalFinalizeError(message: string): boolean {
  return /no utxos to contribute|missing proposal state|missing directory post|missing board destination|missing payment|missing receive script|input.*seen|seen before|already seen|receiverpersistederror\.storage|storage\(/i.test(
    message
  )
}

export {
  isAlreadyHasProposalError,
  isMailboxExpiredError,
  isMissingPaymentError,
  isTerminalFinalizeError,
  withReceiverRefusalReason
}
