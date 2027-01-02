import { t } from '@/locales'

/** Thrown when an Electrum server answers but will not list an address's UTXOs. */
export class ElectrumUtxosRefusedError extends Error {
  readonly server: string

  constructor(server: string, cause: unknown) {
    super(t('error.electrum.utxosRefused', { server }), { cause })
    this.name = 'ElectrumUtxosRefusedError'
    this.server = server
  }
}

/**
 * The Electrum client rejects with the raw JSON-RPC error when the server
 * refuses a request, and with an Error when the connection fails. Codes and
 * texts differ per server, so only that distinction is reliable.
 */
export function toUtxoRequestError(failure: unknown, server: string): Error {
  return failure instanceof Error
    ? failure
    : new ElectrumUtxosRefusedError(server, failure)
}

/** What to tell the user about a refusal, undefined for any other failure. */
export function electrumRefusalText(error: unknown): string | undefined {
  if (!(error instanceof ElectrumUtxosRefusedError)) {
    return undefined
  }
  return `${error.message}. ${t('error.electrum.chooseAnotherServer')}`
}
