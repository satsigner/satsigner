import QuickCrypto from 'react-native-quick-crypto'

/* oxlint-disable promise/prefer-await-to-callbacks -- QuickCrypto KDF APIs are callback-only */

/**
 * Password-based key derivation shared by the app PIN and account passwords.
 * New keys use OWASP interactive Argon2id when the native module is
 * available, falling back to scrypt and then to PBKDF2 with 600k iterations.
 * Callers persist the config next to what they derive, so verification stays
 * possible across upgrades.
 */

export type KdfConfig =
  | {
      memoryKiB: number
      name: 'argon2id'
      parallelism: number
      passes: number
    }
  | { n: number; name: 'scrypt'; p: number; r: number }
  | { iterations: number; name: 'pbkdf2' }

const DIGEST_BYTES = 32

// OWASP interactive Argon2id (m=19 MiB, t=2, p=1). RFC 9106 first-choice
// (64 MiB, t=3, p=4) is a backend hash; on phones it stalls unlock for
// tens of seconds with no error. Verify still uses whatever config is stored.
const ARGON2ID_CONFIG: KdfConfig = {
  memoryKiB: 19_456,
  name: 'argon2id',
  parallelism: 1,
  passes: 2
}

// scrypt N=2^15, r=8, p=1 (~32 MiB) — memory-hard fallback.
export const SCRYPT_CONFIG = { n: 32_768, name: 'scrypt', p: 1, r: 8 } as const

// Cheap availability probes — never run production cost just to see if
// the native API exists.
const ARGON2_PROBE_MEMORY_KIB = 8
const SCRYPT_PROBE_N = 16

// OpenSSL's default maxmem is 32 MiB; N=2^15/r=8 needs ~33.6 MiB.
const SCRYPT_MAXMEM_BYTES = 64 * 1024 * 1024

// OWASP minimum for PBKDF2-HMAC-SHA256.
export const PBKDF2_CONFIG: KdfConfig = {
  iterations: 600_000,
  name: 'pbkdf2'
}

// Digests written before KDF configs were tracked.
export const LEGACY_KDF_CONFIG: KdfConfig = {
  iterations: 10_000,
  name: 'pbkdf2'
}

const PREFERENCE_ORDER: KdfConfig[] = [
  ARGON2ID_CONFIG,
  SCRYPT_CONFIG,
  PBKDF2_CONFIG
]

function digestToHex(result: ArrayBufferView): string {
  return Buffer.from(
    new Uint8Array(result.buffer, result.byteOffset, result.byteLength)
  ).toString('hex')
}

function isValidKdfOutput(
  result: ArrayBufferView | null | undefined
): result is ArrayBufferView {
  return (
    Boolean(result) &&
    ArrayBuffer.isView(result) &&
    result.byteLength === DIGEST_BYTES
  )
}

export function deriveWithConfig(
  secret: string,
  salt: string,
  config: KdfConfig
): Promise<string> {
  switch (config.name) {
    case 'argon2id': {
      const params = {
        memory: config.memoryKiB,
        message: secret,
        nonce: salt,
        parallelism: config.parallelism,
        passes: config.passes,
        tagLength: DIGEST_BYTES
      }
      return new Promise((resolve, reject) => {
        QuickCrypto.argon2('argon2id', params, (err, result) => {
          if (err) {
            reject(err)
            return
          }
          if (!isValidKdfOutput(result)) {
            reject(new Error('KDF returned invalid result'))
            return
          }
          resolve(digestToHex(result))
        })
      })
    }
    case 'scrypt': {
      const options = {
        N: config.n,
        maxmem: SCRYPT_MAXMEM_BYTES,
        p: config.p,
        r: config.r
      }
      return new Promise((resolve, reject) => {
        QuickCrypto.scrypt(
          secret,
          salt,
          DIGEST_BYTES,
          options,
          (err, derivedKey) => {
            if (err) {
              reject(err)
              return
            }
            if (!isValidKdfOutput(derivedKey)) {
              reject(new Error('KDF returned invalid result'))
              return
            }
            resolve(digestToHex(derivedKey))
          }
        )
      })
    }
    case 'pbkdf2': {
      return new Promise((resolve, reject) => {
        QuickCrypto.pbkdf2(
          secret,
          salt,
          config.iterations,
          DIGEST_BYTES,
          'sha256',
          (err, derivedKey) => {
            if (err) {
              reject(err)
              return
            }
            if (!isValidKdfOutput(derivedKey)) {
              reject(new Error('KDF returned invalid result'))
              return
            }
            resolve(digestToHex(derivedKey))
          }
        )
      })
    }
    default: {
      const _exhaustive: never = config
      throw new Error(`Unsupported KDF: ${JSON.stringify(_exhaustive)}`)
    }
  }
}

const availabilityCache = new Map<string, boolean>()

export function markKdfUnavailable(config: KdfConfig) {
  availabilityCache.set(config.name, false)
}

function isKdfAvailable(config: KdfConfig): boolean {
  const cached = availabilityCache.get(config.name)
  if (cached !== undefined) {
    return cached
  }
  try {
    switch (config.name) {
      case 'argon2id': {
        QuickCrypto.argon2Sync('argon2id', {
          memory: ARGON2_PROBE_MEMORY_KIB,
          message: 'probe',
          nonce: '0123456789abcdef',
          parallelism: 1,
          passes: 1,
          tagLength: DIGEST_BYTES
        })
        break
      }
      case 'scrypt': {
        QuickCrypto.scryptSync('probe', '0123456789abcdef', DIGEST_BYTES, {
          N: SCRYPT_PROBE_N,
          maxmem: SCRYPT_MAXMEM_BYTES,
          p: SCRYPT_CONFIG.p,
          r: SCRYPT_CONFIG.r
        })
        break
      }
      case 'pbkdf2': {
        QuickCrypto.pbkdf2Sync('probe', '0123456789abcdef', 1, 1, 'sha256')
        break
      }
      default: {
        const _exhaustive: never = config
        throw new Error(`Unsupported KDF: ${JSON.stringify(_exhaustive)}`)
      }
    }
    availabilityCache.set(config.name, true)
    return true
  } catch {
    availabilityCache.set(config.name, false)
    return false
  }
}

/** Strongest KDF usable in this environment. Cheap probes only — not production cost. */
export function getBestAvailableKdf(): KdfConfig {
  for (const config of PREFERENCE_ORDER) {
    if (isKdfAvailable(config)) {
      return config
    }
  }
  // pbkdf2 has shipped in every supported runtime; unreachable in practice.
  return PBKDF2_CONFIG
}

/** Every KDF usable in this environment, strongest first. */
export function getAvailableKdfs(): KdfConfig[] {
  return PREFERENCE_ORDER.filter((config) => isKdfAvailable(config))
}

/**
 * Derive with production Argon2id/scrypt params. If that cost fails, mark the
 * KDF unusable and try the next one. Cheap probes stay off this path.
 */
export async function deriveWithBestProductionKdf(
  secret: string,
  salt: string
): Promise<{ digest: string; kdf: KdfConfig }> {
  for (const config of PREFERENCE_ORDER) {
    if (!isKdfAvailable(config)) {
      continue
    }
    try {
      const digest = await deriveWithConfig(secret, salt, config)
      return { digest, kdf: config }
    } catch {
      markKdfUnavailable(config)
    }
  }
  throw new Error('No usable KDF')
}

export function serializeKdf(config: KdfConfig): string {
  switch (config.name) {
    case 'argon2id': {
      return `argon2id:m=${config.memoryKiB},t=${config.passes},p=${config.parallelism}`
    }
    case 'scrypt': {
      return `scrypt:N=${config.n},r=${config.r},p=${config.p}`
    }
    case 'pbkdf2': {
      return `pbkdf2:i=${config.iterations}`
    }
    default: {
      const _exhaustive: never = config
      throw new Error(`Unsupported KDF: ${JSON.stringify(_exhaustive)}`)
    }
  }
}

export function parseKdf(serialized: string): KdfConfig | null {
  const argon2 = serialized.match(/^argon2id:m=(\d+),t=(\d+),p=(\d+)$/)
  if (argon2) {
    return {
      memoryKiB: Number(argon2[1]),
      name: 'argon2id',
      parallelism: Number(argon2[3]),
      passes: Number(argon2[2])
    }
  }
  const scrypt = serialized.match(/^scrypt:N=(\d+),r=(\d+),p=(\d+)$/)
  if (scrypt) {
    return {
      n: Number(scrypt[1]),
      name: 'scrypt',
      p: Number(scrypt[3]),
      r: Number(scrypt[2])
    }
  }
  const pbkdf2 = serialized.match(/^pbkdf2:i=(\d+)$/)
  if (pbkdf2) {
    return { iterations: Number(pbkdf2[1]), name: 'pbkdf2' }
  }
  return null
}

export function kdfConfigsEqual(a: KdfConfig, b: KdfConfig): boolean {
  return serializeKdf(a) === serializeKdf(b)
}

/** Timing-safe equality for hex digests of arbitrary length. */
export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) {
    return false
  }
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    // oxlint-disable-next-line unicorn/prefer-code-point -- compares UTF-16 code units
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}
