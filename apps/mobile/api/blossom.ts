import { Buffer } from 'buffer'

import NDK from '@nostr-dev-kit/ndk'
import type { NDKEvent } from '@nostr-dev-kit/ndk'
import * as DocumentPicker from 'expo-document-picker'
import * as FileSystem from 'expo-file-system/legacy'
import { finalizeEvent } from 'nostr-tools'
import * as nostrKinds from 'nostr-tools/kinds'
import QuickCrypto from 'react-native-quick-crypto'
import { z } from 'zod'

import { fetchForEvent, withNetworkEvent } from '@/api/networkLog/recorder'
import { HTTP_STATUS } from '@/constants/http'
import {
  NOSTR_BLOSSOM_AUTH_EXPIRY_SECS,
  NOSTR_BLOSSOM_AUTH_KIND,
  NOSTR_FILES_FETCH_TIMEOUT_MS
} from '@/constants/nostr'
import { MS_PER_SECOND } from '@/constants/time'
import { NostrNoRelaysError } from '@/utils/errors'
import { isSuccessfulHttpStatus } from '@/utils/http'
import { getSecretFromNsec } from '@/utils/nostr'
import { isRecord } from '@/utils/object'
import { optionalLenient, withFallback } from '@/utils/schema'
import { isSafeHttpUrl } from '@/utils/url'

/**
 * BUD-02 blob descriptor as the file list reads it. Only url and sha256 are
 * required: servers omit `uploaded` (older BUD-02 drafts) or send null type
 * and name, so unreadable optional values are dropped instead of hiding the
 * file.
 */
const BlobDescriptorSchema = z.object({
  name: optionalLenient(z.string()),
  sha256: z.string(),
  size: withFallback(z.number(), 0),
  type: optionalLenient(z.string()),
  uploaded: optionalLenient(z.number()),
  url: z.string().refine(isSafeHttpUrl)
})

export type BlobDescriptor = z.infer<typeof BlobDescriptorSchema>

/** Keeps the entries of a BUD-02 list response that are valid blob descriptors. */
function toBlobDescriptors(value: unknown): BlobDescriptor[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.flatMap((item) => {
    const result = BlobDescriptorSchema.safeParse(item)
    return result.success ? [result.data] : []
  })
}

async function parseBlossomList(response: Response): Promise<BlobDescriptor[]> {
  if (
    response.status === HTTP_STATUS.UNAUTHORIZED ||
    response.status === HTTP_STATUS.NOT_FOUND
  ) {
    return []
  }
  if (!response.ok) {
    throw new Error(`Failed to list files (HTTP ${response.status})`)
  }
  const text = await response.text()
  try {
    return toBlobDescriptors(JSON.parse(text))
  } catch {
    return []
  }
}

export async function listBlossomFiles(
  serverUrl: string,
  pubkeyHex: string,
  nsec?: string
): Promise<BlobDescriptor[]> {
  const base = serverUrl.replace(/\/$/, '')
  const url = `${base}/list/${pubkeyHex}`
  // Servers disagree on how they ask for auth (primal answers 400, others
  // 401), so sign the request up front whenever the identity can. Never over
  // plain http, where the auth event could be read and replayed.
  const secretKey =
    nsec && base.startsWith('https://') ? getSecretFromNsec(nsec) : null
  const headers = secretKey
    ? { Authorization: buildListAuthHeader(secretKey, base) }
    : undefined
  const response = await fetchForEvent('nostrBlossomFetch', url, { headers })
  return parseBlossomList(response)
}

function disconnectNdkPool(ndk: NDK): void {
  try {
    for (const relay of ndk.pool?.relays.values() ?? []) {
      relay.disconnect()
    }
  } catch {
    // best-effort cleanup
  }
}

function subscribeOnce(
  ndk: NDK,
  filter: Parameters<NDK['subscribe']>[0],
  onEvent: (event: NDKEvent) => void,
  timeoutMs: number
): Promise<{ hasReachedRelay: boolean }> {
  ndk.connect()
  return new Promise((resolve) => {
    let settled = false

    const sub = ndk.subscribe(filter, { closeOnEose: false })

    const finish = () => {
      if (settled) {
        return
      }
      settled = true
      const hasReachedRelay = ndk.pool.connectedRelays().length > 0
      sub.stop()
      disconnectNdkPool(ndk)
      resolve({ hasReachedRelay })
    }

    sub.on('event', (event: NDKEvent) => {
      onEvent(event)
    })
    sub.on('eose', () => {
      if (ndk.pool.connectedRelays().length > 0) {
        finish()
      }
    })
    setTimeout(finish, timeoutMs)
  })
}

export async function fetchKind10063Servers(
  pubkeyHex: string,
  relays: string[]
): Promise<string[]> {
  const ndk = new NDK({
    autoConnectUserRelays: false,
    enableOutboxModel: false,
    explicitRelayUrls: relays
  })
  const servers: string[] = []
  const { hasReachedRelay } = await subscribeOnce(
    ndk,
    { authors: [pubkeyHex], kinds: [nostrKinds.BlossomServerList], limit: 1 },
    (event) => {
      for (const tag of event.tags) {
        if (tag[0] === 'server' && tag[1] && isSafeHttpUrl(tag[1])) {
          servers.push(tag[1].trim())
        }
      }
    },
    NOSTR_FILES_FETCH_TIMEOUT_MS
  )
  if (servers.length === 0 && !hasReachedRelay) {
    throw new NostrNoRelaysError('No relay reachable for the kind 10063 REQ')
  }
  return [...new Set(servers)]
}

type UploadParams = {
  fileBytes: Uint8Array
  mimeType: string
  nsec: string
  serverUrl: string
}

export async function pickImageForUpload(): Promise<{
  uri: string
  mimeType: string
} | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'image/*' })
  if (result.canceled || !result.assets?.[0]) {
    return null
  }
  const [asset] = result.assets
  return {
    mimeType: asset.mimeType ?? 'application/octet-stream',
    uri: asset.uri
  }
}

export async function readImageFile(fileUri: string): Promise<Uint8Array> {
  const base64 = await FileSystem.readAsStringAsync(fileUri, {
    encoding: FileSystem.EncodingType.Base64
  })
  return Buffer.from(base64, 'base64')
}

function buildListAuthHeader(secretKey: Uint8Array, serverUrl: string): string {
  const now = Math.floor(Date.now() / MS_PER_SECOND)
  const authEvent = finalizeEvent(
    {
      content: 'List blobs',
      created_at: now,
      kind: NOSTR_BLOSSOM_AUTH_KIND,
      tags: [
        ['t', 'list'],
        ['server', new URL(serverUrl).hostname],
        ['expiration', String(now + NOSTR_BLOSSOM_AUTH_EXPIRY_SECS)]
      ]
    },
    secretKey
  )
  return `Nostr ${Buffer.from(JSON.stringify(authEvent)).toString('base64')}`
}

function buildAuthHeader(payloadHash: string, secretKey: Uint8Array): string {
  const now = Math.floor(Date.now() / MS_PER_SECOND)
  const authEvent = finalizeEvent(
    {
      content: 'Upload image',
      created_at: now,
      kind: NOSTR_BLOSSOM_AUTH_KIND,
      tags: [
        ['t', 'upload'],
        ['expiration', String(now + NOSTR_BLOSSOM_AUTH_EXPIRY_SECS)],
        ['x', payloadHash]
      ]
    },
    secretKey
  )
  return `Nostr ${Buffer.from(JSON.stringify(authEvent)).toString('base64')}`
}

function putBinary(
  url: string,
  data: ArrayBuffer,
  mimeType: string,
  authHeader: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('Authorization', authHeader)
    xhr.setRequestHeader('Content-Type', mimeType)
    xhr.addEventListener('load', () => {
      if (isSuccessfulHttpStatus(xhr.status)) {
        resolve(xhr.responseText)
      } else {
        reject(
          new Error(
            `Server rejected upload (HTTP ${xhr.status}): ${xhr.responseText.slice(0, 200)}`
          )
        )
      }
    })
    xhr.addEventListener('error', () =>
      reject(new Error('Network error during upload'))
    )
    xhr.addEventListener('timeout', () => reject(new Error('Upload timed out')))
    withNetworkEvent({ event: 'nostrBlossomUpload' }, () => xhr.send(data))
  })
}

export async function uploadToBlossom(params: UploadParams): Promise<string> {
  const { fileBytes, mimeType, nsec, serverUrl } = params

  const secretKey = getSecretFromNsec(nsec)
  if (!secretKey) {
    throw new Error('Could not read private key from nsec')
  }

  const payloadHash = QuickCrypto.createHash('sha256')
    .update(fileBytes)
    .digest('hex')

  const uploadUrl = `${serverUrl.replace(/\/$/, '')}/upload`
  const authHeader = buildAuthHeader(payloadHash, secretKey)

  // Use XHR to send raw binary — React Native fetch does not reliably
  // transmit Buffer/Uint8Array as a binary body
  const arrayBuffer = new Uint8Array(fileBytes).buffer
  const responseText = await putBinary(
    uploadUrl,
    arrayBuffer,
    mimeType,
    authHeader
  )

  let data: unknown
  try {
    data = JSON.parse(responseText)
  } catch {
    throw new Error('Blossom server returned invalid JSON')
  }

  if (!isRecord(data) || typeof data.url !== 'string' || !data.url) {
    throw new Error('Blossom server response missing URL field')
  }

  return data.url
}
