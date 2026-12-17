const AUTH_MODE_KEY = 'satsigner_auth_mode'
const PIN_KEY = 'satsigner_pin'
const DURESS_PIN_KEY = 'satsigner_duress_pin'
const SALT_KEY = 'satsigner_salt'
const PIN_KDF_KEY = 'satsigner_pin_kdf'
const PIN_KDF_COMMIT_KEY = 'satsigner_pin_kdf_commit'
const PIN_REKEY_JOURNAL_KEY = 'satsigner_pin_rekey_journal'
const DURESS_KDF_KEY = 'satsigner_duress_kdf'
const PIN_LENGTH_KEY = 'satsigner_pin_length'
const SALT_KEY_DURESS = 'satsigner_salt_duress'

const PIN_SIZE = 4
const RANDOM_PIN_BYTE_LENGTH = 32
const PIN_MIN_LENGTH = 4
const PIN_MAX_LENGTH = 8
const APP_PASSWORD_MIN_LENGTH = 6
const APP_PASSWORD_MAX_LENGTH = 128
const DEFAULT_PIN_MAX_TRIES = 5
const DEFAULT_LOCK_DELTA_TIME_SECONDS = 30
const SETTINGS_PIN_MIN_POSSIBLE_TRIES = 3
const SETTINGS_PIN_MAX_POSSIBLE_TRIES = 10
// With unlimited tries, wrong PINs past the free ones lock the pad for a
// doubling delay up to the cap: all 10,000 four-digit PINs take over a year.
const PIN_LOCKOUT_FREE_FAILURES = 5
const PIN_LOCKOUT_BASE_SECONDS = 30
const PIN_LOCKOUT_MAX_SECONDS = 3600
const ACCOUNT_PASSWORD_JOURNAL_PREFIX = 'satsigner_account_password_journal'
const ACCOUNT_PASSWORD_MIN_LENGTH = 8
const ACCOUNT_PASSWORD_MAX_LENGTH = 128
const ACCOUNT_PASSWORD_SALT_BYTES = 16
const DEFAULT_ACCOUNT_PASSWORD_MAX_TRIES = 5
// Maximum Bitcoin cosigner key slots probed in SecureStore for a locked
// password-protected account whose key_count is hidden from SQLite.
const MAX_ACCOUNT_KEY_SLOTS = 15

export {
  ACCOUNT_PASSWORD_JOURNAL_PREFIX,
  ACCOUNT_PASSWORD_MAX_LENGTH,
  ACCOUNT_PASSWORD_MIN_LENGTH,
  ACCOUNT_PASSWORD_SALT_BYTES,
  APP_PASSWORD_MAX_LENGTH,
  APP_PASSWORD_MIN_LENGTH,
  AUTH_MODE_KEY,
  DEFAULT_ACCOUNT_PASSWORD_MAX_TRIES,
  DEFAULT_LOCK_DELTA_TIME_SECONDS,
  DEFAULT_PIN_MAX_TRIES,
  DURESS_KDF_KEY,
  DURESS_PIN_KEY,
  MAX_ACCOUNT_KEY_SLOTS,
  PIN_KDF_COMMIT_KEY,
  PIN_KDF_KEY,
  PIN_KEY,
  PIN_LENGTH_KEY,
  PIN_LOCKOUT_BASE_SECONDS,
  PIN_LOCKOUT_FREE_FAILURES,
  PIN_LOCKOUT_MAX_SECONDS,
  PIN_MAX_LENGTH,
  PIN_REKEY_JOURNAL_KEY,
  PIN_MIN_LENGTH,
  PIN_SIZE,
  RANDOM_PIN_BYTE_LENGTH,
  SALT_KEY,
  SALT_KEY_DURESS,
  SETTINGS_PIN_MAX_POSSIBLE_TRIES,
  SETTINGS_PIN_MIN_POSSIBLE_TRIES
}
