import * as DocumentPicker from 'expo-document-picker'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import { Platform } from 'react-native'

import { saveDocument } from '@/modules/saf-save'
import { sanitizeFilenamePart } from '@/utils/safePath'

const ENCODING_BASE64 = 'base64'
// Exports hold addresses and labels in plain text, so the copy made for the
// share sheet stays out of device backups and does not outlive the share.
const EXPORT_DIR = `${FileSystem.cacheDirectory}exports/`
const PRINT_DIR = `${FileSystem.cacheDirectory}Print/`
const COPIED_FILES_DIRS = [
  EXPORT_DIR,
  `${FileSystem.cacheDirectory}DocumentPicker/`,
  PRINT_DIR
]
const EXPORT_FILENAME = /\.(csv|hex|json|jsonl|pdf|txt)$/i

type ShareFileProps = {
  filename: string
  fileContent: string
  dialogTitle: string
  mimeType: string
}

function sanitizeExportFilename(filename: string): string {
  const trimmed = filename.trim()
  const lastDot = trimmed.lastIndexOf('.')
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return sanitizeFilenamePart(trimmed, 'export')
  }
  const base = sanitizeFilenamePart(trimmed.slice(0, lastDot), 'export')
  const ext = sanitizeFilenamePart(trimmed.slice(lastDot + 1), 'txt')
  return `${base}.${ext}`
}

function deleteExportCopies() {
  return FileSystem.deleteAsync(EXPORT_DIR, { idempotent: true })
}

/** Deletes the PDFs of earlier exports. */
export function deletePrintedCopies() {
  return FileSystem.deleteAsync(PRINT_DIR, { idempotent: true })
}

// Android settles once an app is picked, before that app reads the file:
// there the copy goes with the next export.
async function deleteSharedCopy(uri: string) {
  if (Platform.OS === 'ios') {
    await FileSystem.deleteAsync(uri, { idempotent: true })
  }
}

export async function shareFile({
  filename,
  fileContent,
  dialogTitle,
  mimeType
}: ShareFileProps) {
  const safeFilename = sanitizeExportFilename(filename)
  const fileUri = `${EXPORT_DIR}${safeFilename}`

  await deleteExportCopies()
  await FileSystem.makeDirectoryAsync(EXPORT_DIR, { intermediates: true })
  try {
    await FileSystem.writeAsStringAsync(fileUri, fileContent)
    await Sharing.shareAsync(fileUri, { dialogTitle, mimeType })
  } finally {
    await deleteSharedCopy(EXPORT_DIR)
  }
}

/** Up to version 0.3.15, exported files stayed in the document directory. */
async function findOldExports(directory: string) {
  const names = await FileSystem.readDirectoryAsync(directory)
  return names
    .filter((name) => EXPORT_FILENAME.test(name))
    .map((name) => `${directory}${name}`)
}

/** Deletes the app's own copies of every exported, printed and picked file. */
export async function deleteCopiedFiles() {
  const oldExports = FileSystem.documentDirectory
    ? await findOldExports(FileSystem.documentDirectory)
    : []
  await Promise.all(
    [...COPIED_FILES_DIRS, ...oldExports].map((uri) =>
      FileSystem.deleteAsync(uri, { idempotent: true })
    )
  )
}

type ShareExistingFileProps = {
  fileUri: string
  dialogTitle: string
  mimeType: string
}

export async function shareExistingFile({
  fileUri,
  dialogTitle,
  mimeType
}: ShareExistingFileProps) {
  const available = await Sharing.isAvailableAsync()
  if (!available) {
    throw new Error('Sharing is not available on this device')
  }
  await Sharing.shareAsync(fileUri, { dialogTitle, mimeType })
}

/** Shares a file made only for the share sheet, then deletes it. */
export async function shareTemporaryFile(props: ShareExistingFileProps) {
  try {
    await shareExistingFile(props)
  } finally {
    await deleteSharedCopy(props.fileUri)
  }
}

type SaveExistingFileProps = {
  srcUri: string
  filename: string
  dialogTitle: string
  mimeType: string
}

export async function saveExistingFile({
  srcUri,
  filename,
  dialogTitle,
  mimeType
}: SaveExistingFileProps): Promise<boolean> {
  const safeFilename = sanitizeExportFilename(filename)
  if (Platform.OS === 'android') {
    const data = await FileSystem.readAsStringAsync(srcUri, {
      encoding: FileSystem.EncodingType.Base64
    })
    return saveDocument(safeFilename, mimeType, data, ENCODING_BASE64)
  }

  await shareExistingFile({ dialogTitle, fileUri: srcUri, mimeType })
  return true
}

export async function saveFile({
  filename,
  fileContent,
  dialogTitle,
  mimeType
}: ShareFileProps): Promise<boolean> {
  const safeFilename = sanitizeExportFilename(filename)
  if (Platform.OS === 'android') {
    return saveDocument(safeFilename, mimeType, fileContent, 'utf8')
  }

  await shareFile({
    dialogTitle,
    fileContent,
    filename: safeFilename,
    mimeType
  })
  return true
}

export type PickFileMimeType =
  | 'application/json'
  | 'application/octet-stream'
  | 'text/comma-separated-values'
  | 'text/csv'
  | 'text/plain'
  | '*/*'

export type PickFileProps = {
  type: PickFileMimeType | PickFileMimeType[]
  encodingOrOptions?: FileSystem.ReadingOptions
}

export async function pickFile({ type, encodingOrOptions }: PickFileProps) {
  const file = await DocumentPicker.getDocumentAsync({ type })
  if (file.canceled || !file.assets?.[0]) {
    return
  }
  return FileSystem.readAsStringAsync(file.assets[0].uri, encodingOrOptions)
}
