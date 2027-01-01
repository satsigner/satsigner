import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import { Platform, Share } from 'react-native'

import { copyDocument, saveDocument } from '@/modules/saf-save'
import {
  deleteCopiedFiles,
  saveExistingFile,
  saveFile,
  shareExistingFile,
  shareFile,
  shareTemporaryFile
} from '@/utils/filesystem'

jest.mock<typeof import('@/modules/saf-save')>('@/modules/saf-save', () => ({
  copyDocument: jest.fn(),
  saveDocument: jest.fn()
}))

jest.mock<typeof import('expo-file-system/legacy')>(
  'expo-file-system/legacy',
  () => ({
    EncodingType: { Base64: 'base64', UTF8: 'utf8' },
    cacheDirectory: 'file:///cache/',
    deleteAsync: jest.fn(),
    documentDirectory: 'file:///doc/',
    makeDirectoryAsync: jest.fn(),
    readAsStringAsync: jest.fn(),
    readDirectoryAsync: jest.fn(),
    writeAsStringAsync: jest.fn()
  })
)

jest.mock<typeof import('expo-sharing')>('expo-sharing', () => ({
  isAvailableAsync: jest.fn(),
  shareAsync: jest.fn()
}))

jest.mock<typeof import('expo-document-picker')>(
  'expo-document-picker',
  () => ({
    getDocumentAsync: jest.fn()
  })
)

jest.mock<typeof import('react-native')>('react-native', () => ({
  Platform: { OS: 'ios' },
  Share: {
    dismissedAction: 'dismissedAction',
    share: jest.fn(),
    sharedAction: 'sharedAction'
  }
}))

const mockIsAvailable = jest.mocked(Sharing.isAvailableAsync)
const mockShare = jest.mocked(Sharing.shareAsync)
const mockReadAsString = jest.mocked(FileSystem.readAsStringAsync)
const mockWriteAsString = jest.mocked(FileSystem.writeAsStringAsync)
const mockDelete = jest.mocked(FileSystem.deleteAsync)
const mockSaveDocument = jest.mocked(saveDocument)
const mockCopyDocument = jest.mocked(copyDocument)

const SRC_URI = 'file:///doc/ark/acc-1/bark.db'
const DIALOG = 'Export wallet database'
const MIME = 'application/octet-stream'
const FILENAME = 'bark.db'

describe('shareExistingFile', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    Platform.OS = 'ios'
  })

  it('throws when sharing is unavailable', async () => {
    mockIsAvailable.mockResolvedValueOnce(false)

    await expect(
      shareExistingFile({
        dialogTitle: DIALOG,
        fileUri: SRC_URI,
        mimeType: MIME
      })
    ).rejects.toThrow('Sharing is not available on this device')
    expect(mockShare).not.toHaveBeenCalled()
  })

  it('calls Sharing.shareAsync with the provided file URI', async () => {
    mockIsAvailable.mockResolvedValueOnce(true)
    mockShare.mockResolvedValueOnce(undefined)

    await shareExistingFile({
      dialogTitle: DIALOG,
      fileUri: SRC_URI,
      mimeType: MIME
    })

    expect(mockShare).toHaveBeenCalledWith(SRC_URI, {
      dialogTitle: DIALOG,
      mimeType: MIME
    })
  })
})

describe('shareTemporaryFile', () => {
  const PDF_URI = 'file:///cache/Print/1.pdf'
  const PDF = {
    dialogTitle: 'Save file',
    fileUri: PDF_URI,
    mimeType: 'application/pdf'
  }

  beforeEach(() => {
    jest.clearAllMocks()
    mockIsAvailable.mockResolvedValue(true)
    Platform.OS = 'ios'
  })

  it('deletes the file after sharing', async () => {
    await shareTemporaryFile(PDF)

    expect(mockDelete).toHaveBeenCalledWith(PDF_URI, { idempotent: true })
    expect(mockDelete.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockShare.mock.invocationCallOrder[0]
    )
  })

  it('deletes the file when sharing fails', async () => {
    mockShare.mockRejectedValueOnce(new Error('no share sheet'))

    await expect(shareTemporaryFile(PDF)).rejects.toThrow('no share sheet')
    expect(mockDelete).toHaveBeenCalledWith(PDF_URI, { idempotent: true })
  })

  it('leaves the file on Android for the app that was picked', async () => {
    Platform.OS = 'android'

    await shareTemporaryFile(PDF)

    expect(mockDelete).not.toHaveBeenCalled()
  })
})

describe('shareFile', () => {
  const LABELS = {
    dialogTitle: 'Save file',
    fileContent: '{}',
    filename: 'Labels.json',
    mimeType: 'application/json'
  }
  const EXPORT_URI = 'file:///cache/exports/Labels.json'

  beforeEach(() => {
    jest.clearAllMocks()
    Platform.OS = 'ios'
  })

  it('shares a cached copy and deletes it afterwards', async () => {
    await shareFile(LABELS)

    expect(mockWriteAsString).toHaveBeenCalledWith(EXPORT_URI, '{}')
    expect(mockShare).toHaveBeenCalledWith(EXPORT_URI, {
      dialogTitle: 'Save file',
      mimeType: 'application/json'
    })
    expect(mockDelete.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
      mockShare.mock.invocationCallOrder[0]
    )
  })

  it('deletes the copy when sharing fails', async () => {
    mockShare.mockRejectedValueOnce(new Error('no share sheet'))

    await expect(shareFile(LABELS)).rejects.toThrow('no share sheet')
    expect(mockDelete).toHaveBeenCalledTimes(2)
  })

  it('leaves the copy on Android for the app that was picked', async () => {
    Platform.OS = 'android'

    await shareFile(LABELS)

    expect(mockDelete).toHaveBeenCalledTimes(1)
    expect(mockDelete.mock.invocationCallOrder[0]).toBeLessThan(
      mockWriteAsString.mock.invocationCallOrder[0]
    )
  })
})

describe('deleteCopiedFiles', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('deletes exported, printed and picked files but not the app data', async () => {
    jest
      .mocked(FileSystem.readDirectoryAsync)
      .mockResolvedValueOnce([
        'Labels_1.json',
        'Descriptors_1.txt',
        'ark',
        'mmkv',
        'satsigner.db',
        'satsigner.db-wal',
        'wallets'
      ])

    await deleteCopiedFiles()

    expect(mockDelete.mock.calls.map(([uri]) => uri)).toStrictEqual([
      'file:///cache/exports/',
      'file:///cache/DocumentPicker/',
      'file:///cache/Print/',
      'file:///doc/Labels_1.json',
      'file:///doc/Descriptors_1.txt'
    ])
  })
})

describe('saveExistingFile', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    Platform.OS = 'ios'
  })

  it('falls back to share-sheet on iOS', async () => {
    mockIsAvailable.mockResolvedValueOnce(true)
    mockShare.mockResolvedValueOnce(undefined)

    const didSave = await saveExistingFile({
      dialogTitle: DIALOG,
      filename: FILENAME,
      mimeType: MIME,
      srcUri: SRC_URI
    })

    expect(didSave).toBe(true)
    expect(mockSaveDocument).not.toHaveBeenCalled()
    expect(mockShare).toHaveBeenCalledWith(SRC_URI, {
      dialogTitle: DIALOG,
      mimeType: MIME
    })
  })

  describe('on Android', () => {
    beforeEach(() => {
      Platform.OS = 'android'
    })

    it('copies the file natively through the save-as picker without base64', async () => {
      mockCopyDocument.mockResolvedValueOnce(true)

      const didSave = await saveExistingFile({
        dialogTitle: DIALOG,
        filename: FILENAME,
        mimeType: MIME,
        srcUri: SRC_URI
      })

      expect(didSave).toBe(true)
      expect(mockCopyDocument).toHaveBeenCalledWith(SRC_URI, FILENAME, MIME)
      expect(mockReadAsString).not.toHaveBeenCalled()
      expect(mockSaveDocument).not.toHaveBeenCalled()
      expect(mockWriteAsString).not.toHaveBeenCalled()
      expect(mockShare).not.toHaveBeenCalled()
    })

    it('does not share when the save-as picker is cancelled', async () => {
      mockCopyDocument.mockResolvedValueOnce(false)

      const didSave = await saveExistingFile({
        dialogTitle: DIALOG,
        filename: FILENAME,
        mimeType: MIME,
        srcUri: SRC_URI
      })

      expect(didSave).toBe(false)
      expect(mockReadAsString).not.toHaveBeenCalled()
      expect(mockShare).not.toHaveBeenCalled()
    })
  })
})

describe('saveFile', () => {
  const BACKUP = {
    fileContent: '{"v":1}',
    filename: 'satsigner-backup.json',
    mimeType: 'application/json'
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('writes UTF-8 content through the native save-as picker on Android', async () => {
    Platform.OS = 'android'
    mockSaveDocument.mockResolvedValueOnce(true)

    await expect(saveFile(BACKUP)).resolves.toBe(true)
    expect(mockSaveDocument).toHaveBeenCalledWith(
      'satsigner-backup.json',
      'application/json',
      '{"v":1}',
      'utf8'
    )
    expect(mockWriteAsString).not.toHaveBeenCalled()
    expect(Share.share).not.toHaveBeenCalled()
  })

  describe('on iOS', () => {
    const BACKUP_URI = 'file:///cache/exports/satsigner-backup.json'

    beforeEach(() => {
      Platform.OS = 'ios'
    })

    it('reports a save once the share sheet handed the file over', async () => {
      jest
        .mocked(Share.share)
        .mockResolvedValueOnce({ action: Share.sharedAction })

      await expect(saveFile(BACKUP)).resolves.toBe(true)
      expect(mockWriteAsString).toHaveBeenCalledWith(BACKUP_URI, '{"v":1}')
      expect(Share.share).toHaveBeenCalledWith({ url: BACKUP_URI })
    })

    it('reports no save when the share sheet was closed', async () => {
      jest
        .mocked(Share.share)
        .mockResolvedValueOnce({ action: Share.dismissedAction })

      await expect(saveFile(BACKUP)).resolves.toBe(false)
      expect(mockDelete.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
        jest.mocked(Share.share).mock.invocationCallOrder[0]
      )
    })
  })
})
