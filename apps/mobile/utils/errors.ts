/**
 * Base class for errors Satsigner throws itself. Callers branch with
 * `instanceof` on a subclass instead of matching message text.
 */
class AppError extends Error {
  override name = 'AppError'
}

/** User input failed a check. Its message is translated and safe to show. */
class InvalidInputError extends AppError {
  override name = 'InvalidInputError'
}

/** A server answered with a non-success HTTP status. */
class HttpStatusError extends AppError {
  override name = 'HttpStatusError'
  readonly status: number

  constructor(status: number, message: string, options?: ErrorOptions) {
    super(message, options)
    this.status = status
  }
}

/**
 * An LND REST call returned an error status. `fromLnd` is true when the body
 * is LND's own error, so LND itself handled the request, not a proxy.
 */
class LndApiError extends HttpStatusError {
  override name = 'LndApiError'
  readonly fromLnd: boolean

  constructor(
    status: number,
    message: string,
    fromLnd: boolean,
    options?: ErrorOptions
  ) {
    super(status, message, options)
    this.fromLnd = fromLnd
  }
}

/** A request did not complete within its time budget. */
class RequestTimeoutError extends AppError {
  override name = 'RequestTimeoutError'
}

/** A JSON-RPC server returned an error object. */
class RpcError extends AppError {
  override name = 'RpcError'
  readonly code: number

  constructor(code: number, message: string, options?: ErrorOptions) {
    super(`RPC error ${code}: ${message}`, options)
    this.code = code
  }
}

/** No nostr relay could be reached to publish or fetch. */
class NostrNoRelaysError extends AppError {
  override name = 'NostrNoRelaysError'
}

/** Relays were connected but none finished answering (EOSE) in time. */
class NostrRelayTimeoutError extends AppError {
  override name = 'NostrRelayTimeoutError'
}

type NostrPublishFailure = { reason: string; url: string }

/** No relay accepted a published event. */
class NostrPublishError extends AppError {
  override name = 'NostrPublishError'
  readonly failed: NostrPublishFailure[]

  constructor(failed: NostrPublishFailure[], options?: ErrorOptions) {
    super(
      `Failed to publish to any relay: ${failed
        .map(({ url, reason }) => `${url}: ${reason}`)
        .join('; ')}`,
      options
    )
    this.failed = failed
  }
}

/** Some, but not all, recipients of a multi-recipient send received it. */
class NostrPartialSendError extends AppError {
  override name = 'NostrPartialSendError'
  readonly delivered: string[]
  readonly failed: string[]

  constructor(delivered: string[], failed: string[], options?: ErrorOptions) {
    super(
      `Delivered to ${delivered.length} of ${delivered.length + failed.length} recipients`,
      options
    )
    this.delivered = delivered
    this.failed = failed
  }
}

/** A zap that could not start, with a reason written for the user. */
class NostrZapError extends AppError {
  override name = 'NostrZapError'
}

/**
 * The user closed the account password prompt. Payjoin treats it as a
 * fallback to the original transaction instead of a relay failure to retry.
 */
class SigningCancelledError extends AppError {
  override name = 'SigningCancelledError'
}

export {
  AppError,
  HttpStatusError,
  InvalidInputError,
  LndApiError,
  NostrNoRelaysError,
  NostrPartialSendError,
  NostrPublishError,
  NostrRelayTimeoutError,
  NostrZapError,
  RpcError,
  RequestTimeoutError,
  SigningCancelledError
}
export type { NostrPublishFailure }
