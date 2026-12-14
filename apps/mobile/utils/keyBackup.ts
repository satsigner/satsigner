import { SecretSchema } from '@/types/models/Account'
import type { Key, Secret } from '@/types/models/Account'
import { isPrivateKeyHex, wifImportSecret } from '@/utils/wif'

type BackupKeySecret = {
  /**
   * A password-protected key's stored secret, envelope included. It stays
   * sealed in the backup, so the backup never holds the open seed.
   */
  lockedSecret?: Secret
  passphrase?: string
  privateKey?: string
  privateKeyCompressed?: boolean
  seedWords?: string
}

type BackupKeyWithSecret = BackupKeySecret &
  Pick<Key, 'creationType' | 'scriptVersion'>

function backupKeySecretFields(secret: Secret): BackupKeySecret {
  if (secret.locked) {
    return { lockedSecret: secret }
  }
  return {
    ...(secret.passphrase !== undefined && { passphrase: secret.passphrase }),
    ...(secret.mnemonic !== undefined && { seedWords: secret.mnemonic }),
    ...(secret.privateKey !== undefined && { privateKey: secret.privateKey }),
    ...(secret.privateKeyCompressed !== undefined && {
      privateKeyCompressed: secret.privateKeyCompressed
    })
  }
}

function lockedSecretFromBackup(value: unknown): Secret | undefined {
  const parsed = SecretSchema.safeParse(value)
  if (!parsed.success || !parsed.data.locked) {
    return
  }
  return parsed.data
}

function hasBackupKeySecret(key: Record<string, unknown>) {
  return (
    key.seedWords !== undefined ||
    key.passphrase !== undefined ||
    key.privateKey !== undefined ||
    lockedSecretFromBackup(key.lockedSecret) !== undefined
  )
}

function seedSecretFromBackup(key: BackupKeySecret) {
  if (key.seedWords === undefined && key.passphrase === undefined) {
    return
  }
  return {
    ...(key.seedWords !== undefined && { mnemonic: key.seedWords }),
    ...(key.passphrase !== undefined && { passphrase: key.passphrase })
  }
}

function wifSecretFromBackup(key: BackupKeyWithSecret) {
  const { privateKey, privateKeyCompressed, scriptVersion } = key
  if (
    privateKey === undefined ||
    privateKeyCompressed === undefined ||
    !scriptVersion ||
    !isPrivateKeyHex(privateKey)
  ) {
    return
  }
  return wifImportSecret(
    { compressed: privateKeyCompressed, ok: true, privateKeyHex: privateKey },
    scriptVersion
  )
}

function secretFromBackupKey(key: BackupKeyWithSecret): Secret | undefined {
  const locked = lockedSecretFromBackup(key.lockedSecret)
  if (locked) {
    return locked
  }
  if (key.creationType === 'importWif') {
    return wifSecretFromBackup(key)
  }
  return seedSecretFromBackup(key)
}

/** True when the backup key restores a password-protected secret. */
function isLockedBackupKey(key: BackupKeySecret): boolean {
  return lockedSecretFromBackup(key.lockedSecret) !== undefined
}

export {
  type BackupKeySecret,
  backupKeySecretFields,
  hasBackupKeySecret,
  isLockedBackupKey,
  secretFromBackupKey
}
