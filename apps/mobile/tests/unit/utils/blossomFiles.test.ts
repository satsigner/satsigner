import { fetchKind10063Servers, listBlossomFiles } from '@/api/blossom'
import { NOSTR_BLOSSOM_DEFAULT_SERVER } from '@/constants/nostr'
import {
  buildBlossomFileDetailItems,
  deduplicateBlossomFilesBySha256,
  fetchAllBlossomFiles,
  filterBlossomFilesByType,
  findBlossomFileBySha256,
  formatBlossomFileSize,
  getAvailableBlossomFileFilters,
  getBlossomFileDisplayName,
  getBlossomFileExtension,
  isBlossomImageMime,
  mimeToFileCategory,
  resolveBlossomServers
} from '@/utils/blossomFiles'

jest.mock<typeof import('@/api/blossom')>('@/api/blossom', () => ({
  ...jest.requireActual<typeof import('@/api/blossom')>('@/api/blossom'),
  fetchKind10063Servers: jest.fn(),
  listBlossomFiles: jest.fn()
}))

jest.mock<typeof import('@/locales')>('@/locales', () => ({
  t: (key: string) => key
}))

describe('formatBlossomFileSize', () => {
  it('formats bytes and kilobytes', () => {
    expect(formatBlossomFileSize(512)).toBe('512 B')
    expect(formatBlossomFileSize(2048)).toBe('2 KB')
  })
})

describe('mimeToFileCategory', () => {
  it('maps common mime types', () => {
    expect(mimeToFileCategory('image/png')).toBe('image')
    expect(mimeToFileCategory('video/mp4')).toBe('video')
    expect(mimeToFileCategory('application/pdf')).toBe('document')
    expect(mimeToFileCategory(undefined)).toBe('other')
  })
})

describe('getBlossomFileDisplayName', () => {
  it('prefers explicit name', () => {
    expect(
      getBlossomFileDisplayName({
        name: 'avatar.png',
        sha256: 'abc',
        size: 1,
        uploaded: 0,
        url: 'https://example.com/blob'
      })
    ).toBe('avatar.png')
  })

  it('falls back to url segment', () => {
    expect(
      getBlossomFileDisplayName({
        sha256: 'abc',
        size: 1,
        uploaded: 0,
        url: 'https://example.com/photo.jpg'
      })
    ).toBe('photo.jpg')
  })
})

describe('getBlossomFileExtension', () => {
  it('returns uppercase extension', () => {
    expect(
      getBlossomFileExtension({
        name: 'notes.PDF',
        sha256: 'abc',
        size: 1,
        uploaded: 0,
        url: 'https://example.com/blob'
      })
    ).toBe('PDF')
  })
})

describe('deduplicateBlossomFilesBySha256', () => {
  it('keeps first blob per hash', () => {
    const blobs = deduplicateBlossomFilesBySha256([
      {
        name: 'first',
        sha256: 'hash-a',
        size: 1,
        uploaded: 1,
        url: 'https://a.example'
      },
      {
        name: 'duplicate',
        sha256: 'hash-a',
        size: 2,
        uploaded: 2,
        url: 'https://b.example'
      }
    ])

    expect(blobs).toHaveLength(1)
    expect(blobs[0].name).toBe('first')
  })
})

describe('getAvailableBlossomFileFilters', () => {
  it('returns all plus categories present in files', () => {
    const filters = getAvailableBlossomFileFilters([
      {
        sha256: 'a',
        size: 1,
        type: 'image/png',
        uploaded: 1,
        url: 'https://a.example'
      },
      {
        sha256: 'b',
        size: 1,
        type: 'video/mp4',
        uploaded: 1,
        url: 'https://b.example'
      }
    ])

    expect(filters).toStrictEqual(['all', 'image', 'video'])
  })
})

describe('filterBlossomFilesByType', () => {
  it('filters by category', () => {
    const files = [
      {
        sha256: 'a',
        size: 1,
        type: 'image/png',
        uploaded: 1,
        url: 'https://a.example'
      },
      {
        sha256: 'b',
        size: 1,
        type: 'video/mp4',
        uploaded: 1,
        url: 'https://b.example'
      }
    ]

    expect(filterBlossomFilesByType(files, 'image')).toHaveLength(1)
    expect(filterBlossomFilesByType(files, 'all')).toHaveLength(2)
  })
})

describe('findBlossomFileBySha256', () => {
  it('finds matching file', () => {
    const file = {
      name: 'avatar.png',
      sha256: 'hash-a',
      size: 1,
      uploaded: 1,
      url: 'https://a.example'
    }

    expect(findBlossomFileBySha256([file], 'hash-a')).toBe(file)
  })
})

describe('isBlossomImageMime', () => {
  it('detects image mime types', () => {
    expect(isBlossomImageMime('image/png')).toBe(true)
    expect(isBlossomImageMime('video/mp4')).toBe(false)
  })
})

describe('buildBlossomFileDetailItems', () => {
  it('includes core metadata fields', () => {
    const items = buildBlossomFileDetailItems({
      name: 'avatar.png',
      sha256: 'hash-a',
      size: 2048,
      type: 'image/png',
      uploaded: 1_700_000_000,
      url: 'https://a.example/avatar.png'
    })

    expect(items).toHaveLength(8)
    expect(items[0][0]).toBe('nostrIdentity.files.detail.name')
    expect(items[7][0]).toBe('nostrIdentity.files.detail.url')
  })
})

describe('resolveBlossomServers', () => {
  const PUBKEY_HEX = 'a'.repeat(64)
  const RELAYS = ['wss://relay.example']

  it('prefers the configured servers', async () => {
    await expect(
      resolveBlossomServers(PUBKEY_HEX, ['https://mine.example'], RELAYS)
    ).resolves.toStrictEqual(['https://mine.example'])
    expect(fetchKind10063Servers).not.toHaveBeenCalled()
  })

  it('uses the kind 10063 list when nothing is configured', async () => {
    jest
      .mocked(fetchKind10063Servers)
      .mockResolvedValueOnce(['https://listed.example'])
    await expect(
      resolveBlossomServers(PUBKEY_HEX, [], RELAYS)
    ).resolves.toStrictEqual(['https://listed.example'])
  })

  it('falls back to the default upload server', async () => {
    jest.mocked(fetchKind10063Servers).mockResolvedValueOnce([])
    await expect(
      resolveBlossomServers(PUBKEY_HEX, [], RELAYS)
    ).resolves.toStrictEqual([NOSTR_BLOSSOM_DEFAULT_SERVER])
  })

  it('falls back to the default upload server when no relay can be reached', async () => {
    jest
      .mocked(fetchKind10063Servers)
      .mockRejectedValueOnce(new Error('No relay reachable'))
    await expect(
      resolveBlossomServers(PUBKEY_HEX, [], RELAYS)
    ).resolves.toStrictEqual([NOSTR_BLOSSOM_DEFAULT_SERVER])
  })
})

describe('fetchAllBlossomFiles', () => {
  const PUBKEY_HEX = 'a'.repeat(64)
  const SERVERS = ['https://a.example', 'https://b.example']
  const file = {
    sha256: 'hash-a',
    size: 1,
    uploaded: 1,
    url: 'https://a.example/hash-a'
  }

  it('lists the files of the servers that answered', async () => {
    jest
      .mocked(listBlossomFiles)
      .mockRejectedValueOnce(new Error('Server down'))
      .mockResolvedValueOnce([file])
    await expect(
      fetchAllBlossomFiles(SERVERS, PUBKEY_HEX)
    ).resolves.toStrictEqual([file])
  })

  it('fails when no server answered', async () => {
    jest.mocked(listBlossomFiles).mockRejectedValue(new Error('Server down'))
    await expect(fetchAllBlossomFiles(SERVERS, PUBKEY_HEX)).rejects.toThrow(
      'Server down'
    )
  })
})
