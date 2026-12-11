import * as FileSystem from 'expo-file-system/legacy'

import { assertSafePathSegment } from '@/utils/safePath'

function getDocumentDirectory(): string {
  const dir = FileSystem.documentDirectory
  if (!dir) {
    throw new Error('Document directory is unavailable')
  }
  return dir
}

function uriToPath(uri: string): string {
  const stripped = uri.startsWith('file://') ? uri.slice('file://'.length) : uri
  try {
    return decodeURIComponent(stripped)
  } catch {
    return stripped
  }
}

function getArkDatadirUri(accountId: string): string {
  const safeId = assertSafePathSegment(accountId, 'ark account id')
  return `${getDocumentDirectory()}ark/${safeId}/`
}

function getArkSwapUri(accountId: string): string {
  const safeId = assertSafePathSegment(accountId, 'ark account id')
  return `${getDocumentDirectory()}ark-swap/${safeId}/`
}

async function ensureArkDatadir(accountId: string): Promise<string> {
  const uri = getArkDatadirUri(accountId)
  const info = await FileSystem.getInfoAsync(uri)
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(uri, { intermediates: true })
  }
  return uriToPath(uri)
}

async function deleteArkDatadir(accountId: string): Promise<void> {
  await FileSystem.deleteAsync(getArkDatadirUri(accountId), {
    idempotent: true
  })
  await FileSystem.deleteAsync(getArkSwapUri(accountId), { idempotent: true })
}

const MAIN_SQLITE_FILE_RE = /\.(?:db|sqlite|sqlite3)$/i

function isMainSqliteFile(name: string): boolean {
  return MAIN_SQLITE_FILE_RE.test(name)
}

async function findArkDbFile(accountId: string): Promise<string | null> {
  const dirUri = getArkDatadirUri(accountId)
  const info = await FileSystem.getInfoAsync(dirUri)
  if (!info.exists) {
    return null
  }
  const entries = await FileSystem.readDirectoryAsync(dirUri)
  const dbFile = entries.find(isMainSqliteFile)
  return dbFile ? `${dirUri}${dbFile}` : null
}

export { deleteArkDatadir, ensureArkDatadir, findArkDbFile }
