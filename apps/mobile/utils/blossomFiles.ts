import { fetchKind10063Servers, listBlossomFiles } from '@/api/blossom'
import type { BlobDescriptor } from '@/api/blossom'
import { NostrAPI } from '@/api/nostr'
import { BYTES_PER_KIB } from '@/constants/format'
import {
  NOSTR_BLOSSOM_DEFAULT_SERVER,
  NOSTR_BLOSSOM_FILE_DISPLAY_HASH_LENGTH
} from '@/constants/nostr'
import { MS_PER_SECOND } from '@/constants/time'
import { t } from '@/locales'
import type {
  BlossomFileCategory,
  BlossomFileTypeFilter
} from '@/types/models/Blossom'
import { formatBytes } from '@/utils/format'

const BLOSSOM_FILE_TYPE_FILTERS: BlossomFileCategory[] = [
  'image',
  'video',
  'audio',
  'document',
  'other'
]

type BlossomFileDetailItem =
  | [string, string | number | undefined]
  | [string, string | number | undefined, { copyToClipboard?: boolean }]

export const formatBlossomFileSize = (bytes: number) =>
  formatBytes(bytes, BYTES_PER_KIB)

export function formatBlossomUploadDate(unixTs: number): string {
  const date = new Date(unixTs * MS_PER_SECOND)
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })
}

function formatBlossomUploadDateTime(unixTs: number): string {
  const date = new Date(unixTs * MS_PER_SECOND)
  return date.toLocaleString(undefined, {
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

export function mimeToFileCategory(mime?: string): BlossomFileCategory {
  if (!mime) {
    return 'other'
  }
  if (mime.startsWith('image/')) {
    return 'image'
  }
  if (mime.startsWith('video/')) {
    return 'video'
  }
  if (mime.startsWith('audio/')) {
    return 'audio'
  }
  if (mime.startsWith('text/') || mime === 'application/pdf') {
    return 'document'
  }
  return 'other'
}

export function isBlossomImageMime(mime?: string): boolean {
  return mime?.startsWith('image/') === true
}

function getBlossomFileCategoryLabel(category: BlossomFileCategory): string {
  return t(`nostrIdentity.files.category.${category}`)
}

export function getBlossomFileTypeFilterLabel(
  filter: BlossomFileTypeFilter
): string {
  if (filter === 'all') {
    return t('nostrIdentity.files.filter.all')
  }

  return getBlossomFileCategoryLabel(filter)
}

export function getBlossomFileDisplayName(file: BlobDescriptor): string {
  return (
    file.name ??
    file.url.split('/').pop() ??
    file.sha256.slice(0, NOSTR_BLOSSOM_FILE_DISPLAY_HASH_LENGTH)
  )
}

export function getBlossomFileExtension(file: BlobDescriptor): string {
  const filename = getBlossomFileDisplayName(file)
  return filename.split('.').pop()?.toUpperCase() ?? ''
}

export function getAvailableBlossomFileFilters(
  files: BlobDescriptor[]
): BlossomFileTypeFilter[] {
  const filters: BlossomFileTypeFilter[] = ['all']
  const categoryCounts: Partial<Record<BlossomFileCategory, number>> = {}

  for (const file of files) {
    const category = mimeToFileCategory(file.type)
    categoryCounts[category] = (categoryCounts[category] ?? 0) + 1
  }

  for (const category of BLOSSOM_FILE_TYPE_FILTERS) {
    if (categoryCounts[category]) {
      filters.push(category)
    }
  }

  return filters
}

export function filterBlossomFilesByType(
  files: BlobDescriptor[],
  filter: BlossomFileTypeFilter
): BlobDescriptor[] {
  if (filter === 'all') {
    return files
  }

  return files.filter((file) => mimeToFileCategory(file.type) === filter)
}

export function findBlossomFileBySha256(
  files: BlobDescriptor[],
  sha256: string
): BlobDescriptor | undefined {
  return files.find((file) => file.sha256 === sha256)
}

export function buildBlossomFileDetailItems(
  file: BlobDescriptor
): BlossomFileDetailItem[] {
  return [
    [
      t('nostrIdentity.files.detail.name'),
      file.name ?? '-',
      { copyToClipboard: !!file.name }
    ],
    [
      t('nostrIdentity.files.detail.extension'),
      getBlossomFileExtension(file) || '-'
    ],
    [
      t('nostrIdentity.files.detail.category'),
      getBlossomFileCategoryLabel(mimeToFileCategory(file.type))
    ],
    [
      t('nostrIdentity.files.detail.mime'),
      file.type ?? '-',
      { copyToClipboard: !!file.type }
    ],
    [t('nostrIdentity.files.detail.size'), formatBlossomFileSize(file.size)],
    [
      t('nostrIdentity.files.detail.uploaded'),
      file.uploaded ? formatBlossomUploadDateTime(file.uploaded) : '-'
    ],
    [t('nostrIdentity.files.detail.sha256'), file.sha256],
    [t('nostrIdentity.files.detail.url'), file.url]
  ]
}

export function deduplicateBlossomFilesBySha256(
  blobs: BlobDescriptor[]
): BlobDescriptor[] {
  const seen = new Set<string>()
  return blobs.filter((blob) => {
    if (seen.has(blob.sha256)) {
      return false
    }
    seen.add(blob.sha256)
    return true
  })
}

export async function fetchAllBlossomFiles(
  servers: string[],
  pubkeyHex: string,
  nsec?: string
): Promise<BlobDescriptor[]> {
  const results = await Promise.allSettled(
    servers.map((url) => listBlossomFiles(url, pubkeyHex, nsec))
  )
  const failures = results.filter((result) => result.status === 'rejected')
  if (failures.length > 0 && failures.length === results.length) {
    throw failures[0].reason
  }
  const blobs = results.flatMap((result) =>
    result.status === 'fulfilled' ? result.value : []
  )
  return deduplicateBlossomFilesBySha256(blobs)
}

export function blossomFilesQueryKey(pubkeyHex: string, servers: string[]) {
  return ['blossom', 'files', pubkeyHex, servers.join(',')] as const
}

/**
 * Configured servers, else the kind 10063 list, else the server uploads use
 * by default, so files uploaded from this app are always listed, even when
 * no relay can be reached.
 */
export async function resolveBlossomServers(
  pubkeyHex: string,
  configuredServers: string[],
  relays: string[]
): Promise<string[]> {
  if (configuredServers.length > 0) {
    return configuredServers
  }

  const discovered = await fetchKind10063Servers(pubkeyHex, relays).catch(
    () => []
  )
  return discovered.length > 0 ? discovered : [NOSTR_BLOSSOM_DEFAULT_SERVER]
}

export function getBlossomRelays(
  identityRelays: string[] | undefined,
  globalRelays: string[]
): string[] {
  if (identityRelays?.length) {
    return identityRelays
  }

  if (globalRelays.length > 0) {
    return globalRelays
  }

  return NostrAPI.INDEXING_RELAYS
}
