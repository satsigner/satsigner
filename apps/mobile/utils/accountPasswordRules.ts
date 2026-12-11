import {
  ACCOUNT_PASSWORD_MAX_LENGTH,
  ACCOUNT_PASSWORD_MIN_LENGTH
} from '@/config/auth'

type AccountPasswordRule =
  | 'length'
  | 'lowercase'
  | 'uppercase'
  | 'digit'
  | 'symbol'
  | 'common'

const ACCOUNT_PASSWORD_RULES: readonly AccountPasswordRule[] = [
  'length',
  'lowercase',
  'uppercase',
  'digit',
  'symbol',
  'common'
]

// Passwords that pass the character rules but top every breach list.
const COMMON_PASSWORDS = new Set([
  'p@ssw0rd',
  'p@ssword1',
  'passw0rd!',
  'password1!',
  'password123!',
  'qwerty123!',
  'qwerty1!',
  'welcome1!',
  'welcome123!',
  'letmein1!',
  'admin123!',
  'abc123!@#',
  'iloveyou1!',
  'bitcoin1!',
  'bitcoin123!',
  'satoshi1!',
  'changeme1!',
  'summer2024!',
  'winter2024!',
  'monkey123!',
  'dragon123!',
  'football1!',
  'baseball1!',
  'trustno1!',
  'sunshine1!',
  'princess1!',
  'master123!',
  'zaq1@wsx',
  '1qaz@wsx',
  '1q2w3e4r!'
])

/**
 * Account passwords are normalized before checking or deriving, so the same
 * characters typed on different keyboards make the same key.
 */
function normalizeAccountPassword(password: string): string {
  return password.normalize('NFKC')
}

function failsRule(password: string, rule: AccountPasswordRule): boolean {
  switch (rule) {
    case 'length': {
      return (
        password.length < ACCOUNT_PASSWORD_MIN_LENGTH ||
        password.length > ACCOUNT_PASSWORD_MAX_LENGTH
      )
    }
    case 'lowercase': {
      return !/\p{Ll}/u.test(password)
    }
    case 'uppercase': {
      return !/\p{Lu}/u.test(password)
    }
    case 'digit': {
      return !/\p{Nd}/u.test(password)
    }
    case 'symbol': {
      return !/[^\p{L}\p{Nd}]/u.test(password)
    }
    case 'common': {
      return COMMON_PASSWORDS.has(password.toLowerCase())
    }
    default: {
      const _exhaustive: never = rule
      return _exhaustive
    }
  }
}

/** The rules the password breaks, in display order. Empty when it is valid. */
function getAccountPasswordFailures(password: string): AccountPasswordRule[] {
  const normalized = normalizeAccountPassword(password)
  return ACCOUNT_PASSWORD_RULES.filter((rule) => failsRule(normalized, rule))
}

function isValidAccountPassword(password: string): boolean {
  return getAccountPasswordFailures(password).length === 0
}

export {
  ACCOUNT_PASSWORD_RULES,
  type AccountPasswordRule,
  getAccountPasswordFailures,
  isValidAccountPassword,
  normalizeAccountPassword
}
