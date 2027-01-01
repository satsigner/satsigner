/** The `guardrail` hosts are in payees saved before the SDK moved to `api`. */
const BRANTA_HTTPS_HOSTS = [
  'api.branta.pro',
  'api.staging.branta.pro',
  'guardrail.branta.pro',
  'staging.guardrail.branta.pro'
] as const

const BRANTA_LOOKUP_TIMEOUT_MS = 8000

const BRANTA_PAYEE_NAME_MAX_LENGTH = 64

const BRANTA_PAYEE_DESCRIPTION_MAX_LENGTH = 280

export {
  BRANTA_HTTPS_HOSTS,
  BRANTA_LOOKUP_TIMEOUT_MS,
  BRANTA_PAYEE_DESCRIPTION_MAX_LENGTH,
  BRANTA_PAYEE_NAME_MAX_LENGTH
}
