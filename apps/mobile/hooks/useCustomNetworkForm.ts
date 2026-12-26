/**
 * Custom Network Form Hook
 *
 * TODO: Add URL parsing utility function
 * - Parse full URLs like "ssl://electrum.example.com:50002" into protocol, host, port
 * - Handle both Electrum (ssl://, tls://, tcp://) and Esplora (https://) formats
 * - Validate parsed components and provide helpful error messages
 * - Support clipboard paste and QR code scan integration
 */

import { useCallback, useState } from 'react'

import {
  RPC_DEFAULT_PORT_MAINNET,
  RPC_DEFAULT_PORT_SIGNET,
  RPC_DEFAULT_PORT_TESTNET
} from '@/constants/rpc'
import type {
  Backend,
  Network,
  ProxyConfig,
  Server
} from '@/types/settings/blockchain'
import { trimOnionAddress } from '@/utils/format'
import { isValidDomainName, isValidIPAddress } from '@/utils/url'

const DEFAULT_PROXY_HOST = 'localhost'
const DEFAULT_PROXY_PORT = 9050

/** ssl://host:port, tcp://..., optional :s or :t mode suffix */
const ELECTRUM_FULL_URL_WITH_MODE_REGEX =
  /^(ssl|tls|tcp|electrum):\/\/([^:/\s]+):(\d+)(?::([st]))?$/i

/** host:port with optional :s / :t (Electrum shorthand, no scheme) */
const ELECTRUM_HOST_PORT_WITH_MODE_REGEX = /^([^:/\s]+):(\d+)(?::([st]))?$/i

/** v2 or v3 onion service hostname only */
const ELECTRUM_ONION_HOST_ONLY_REGEX = /^[a-z2-7]{16,56}\.onion$/i

/** Persisted electrum server URL from settings (scheme, host, port) */
const STORED_ELECTRUM_SERVER_URL_REGEX = /^(ssl|tls|tcp):\/\/([^:/]+):(\d+)$/

const TRIM_SURROUNDING_QUOTES_REGEX = /^['"]+|['"]+$/g

const TRAILING_SLASHES_REGEX = /\/+$/

type CustomNetworkFormData = {
  backend: Backend
  host: string
  isPrivate: boolean
  name: string
  port: string
  protocol: 'tcp' | 'ssl'
  proxy: ProxyConfig
  rpcPassword: string
  rpcScanFromHeight: string
  rpcUsername: string
  rpcWalletName: string
}

type ParsedElectrumUrl = {
  host: string
  port: string
  protocol: 'ssl' | 'tcp'
}

type ParsedCustomBackendPaste =
  | {
      backend: 'electrum'
      host: string
      port: string
      protocol: 'ssl' | 'tcp'
    }
  | {
      backend: 'esplora'
      host: string
      port: string
    }
  | {
      backend: 'rpc'
      host: string
      port: string
      rpcPassword?: string
      rpcUsername?: string
    }
  | {
      host: string
    }

/** The form keeps the API path in the host field: `mempool.space/signet/api`. */
function esploraHostFromUrl(url: URL) {
  return `${url.hostname}${url.pathname.replace(TRAILING_SLASHES_REGEX, '')}`
}

function buildEsploraUrl(host: string, port: string) {
  if (!port) {
    return `https://${host}`
  }
  const [hostname, ...path] = host.split('/')
  return `https://${[`${hostname}:${port}`, ...path].join('/')}`
}

function parseElectrumUrl(normalized: string): ParsedElectrumUrl | null {
  const protocolUrlMatch = normalized.match(ELECTRUM_FULL_URL_WITH_MODE_REGEX)

  if (protocolUrlMatch) {
    const [, scheme, host, port, mode] = protocolUrlMatch
    const protocol =
      mode === 't' || scheme.toLowerCase() === 'tcp' ? 'tcp' : 'ssl'

    return {
      host,
      port,
      protocol
    }
  }

  const hostPortModeMatch = normalized.match(ELECTRUM_HOST_PORT_WITH_MODE_REGEX)

  if (hostPortModeMatch) {
    const [, host, port, mode] = hostPortModeMatch

    return {
      host,
      port,
      protocol: mode === 't' ? 'tcp' : 'ssl'
    }
  }

  const onionHostOnlyMatch = normalized.match(ELECTRUM_ONION_HOST_ONLY_REGEX)
  if (onionHostOnlyMatch) {
    return {
      host: onionHostOnlyMatch[0],
      port: '50002',
      protocol: 'ssl'
    }
  }

  return null
}

/**
 * Parse clipboard / QR text for the custom backend form.
 * Accepts full Electrum / Esplora / RPC URLs, host:port shorthand,
 * and bare IP or domain (paste under the host field).
 */
function parseCustomBackendPaste(
  urlString: string
): ParsedCustomBackendPaste | null {
  const raw = urlString.trim()
  if (!raw) {
    return null
  }
  const candidate = raw.replace(TRIM_SURROUNDING_QUOTES_REGEX, '').trim()
  if (!candidate) {
    return null
  }

  const electrumUrl = parseElectrumUrl(candidate)

  if (electrumUrl) {
    return {
      backend: 'electrum',
      host: electrumUrl.host,
      port: electrumUrl.port,
      protocol: electrumUrl.protocol
    }
  }

  try {
    const u = new URL(candidate)
    if (u.protocol === 'http:') {
      return {
        backend: 'rpc',
        host: u.hostname,
        port: u.port || '',
        rpcPassword: u.password ? decodeURIComponent(u.password) : undefined,
        rpcUsername: u.username ? decodeURIComponent(u.username) : undefined
      }
    }
    if (u.protocol === 'https:') {
      return {
        backend: 'esplora',
        host: esploraHostFromUrl(u),
        port: u.port && u.port !== '443' ? u.port : ''
      }
    }
  } catch {
    // Not an absolute URL — fall through to bare host checks.
  }

  // Paste under host often has just an IP or hostname (see placeholders).
  if (isValidIPAddress(candidate) || isValidDomainName(candidate)) {
    return { host: candidate }
  }

  return null
}

function defaultRpcPort(network: Network): number {
  if (network === 'testnet') {
    return RPC_DEFAULT_PORT_TESTNET
  }
  if (network === 'signet') {
    return RPC_DEFAULT_PORT_SIGNET
  }
  return RPC_DEFAULT_PORT_MAINNET
}

/** Common Electrum/Fulcrum listen ports per network (tcp / ssl). */
type ElectrumDefaultPorts = {
  ssl: number
  tcp: number
}

function defaultElectrumPorts(network: Network): ElectrumDefaultPorts {
  if (network === 'testnet') {
    return { ssl: 51_002, tcp: 51_001 }
  }
  if (network === 'signet') {
    return { ssl: 60_002, tcp: 60_001 }
  }
  return { ssl: 50_002, tcp: 50_001 }
}

export {
  buildEsploraUrl,
  defaultElectrumPorts,
  defaultRpcPort,
  parseCustomBackendPaste
}
export type { ParsedCustomBackendPaste }

export function useCustomNetworkForm(network: Network = 'bitcoin') {
  const [formData, setFormData] = useState<CustomNetworkFormData>({
    backend: 'electrum',
    host: '',
    isPrivate: false,
    name: '',
    port: '',
    protocol: 'ssl',
    proxy: {
      enabled: false,
      host: DEFAULT_PROXY_HOST,
      port: DEFAULT_PROXY_PORT
    },
    rpcPassword: '',
    rpcScanFromHeight: '',
    rpcUsername: '',
    rpcWalletName: ''
  })

  function updateField(field: keyof CustomNetworkFormData, value: string) {
    const trimmedValue =
      field === 'host' || field === 'port' ? value.trim() : value
    setFormData((prev) => ({ ...prev, [field]: trimmedValue }))
  }

  function updateProxyField(proxy: ProxyConfig) {
    setFormData((prev) => ({ ...prev, proxy }))
  }

  function updatePrivateField(isPrivate: boolean) {
    setFormData((prev) => ({ ...prev, isPrivate }))
  }

  function constructUrl() {
    if (formData.backend === 'esplora') {
      return buildEsploraUrl(formData.host, formData.port.trim())
    }
    if (formData.backend === 'rpc') {
      const port = formData.port.trim() || String(defaultRpcPort(network))
      return `http://${formData.host}:${port}`
    }
    const protocol = formData.protocol === 'ssl' ? 'ssl' : 'tcp'
    return `${protocol}://${formData.host}:${formData.port}`
  }

  function constructTrimmedUrl() {
    if (!formData.host) {
      return ''
    }
    if (formData.backend === 'electrum' && !formData.port) {
      return ''
    }
    const fullUrl = constructUrl()
    return trimOnionAddress(fullUrl)
  }

  function resetForm() {
    setFormData({
      backend: 'electrum',
      host: '',
      isPrivate: false,
      name: '',
      port: '',
      protocol: 'ssl',
      proxy: {
        enabled: false,
        host: DEFAULT_PROXY_HOST,
        port: DEFAULT_PROXY_PORT
      },
      rpcPassword: '',
      rpcScanFromHeight: '',
      rpcUsername: '',
      rpcWalletName: ''
    })
  }

  const loadServer = useCallback((server: Server) => {
    if (server.backend === 'electrum') {
      const match = server.url.match(STORED_ELECTRUM_SERVER_URL_REGEX)
      const protocol =
        match && (match[1] === 'ssl' || match[1] === 'tls') ? 'ssl' : 'tcp'
      const host = match ? match[2] : ''
      const port = match ? match[3] : ''
      setFormData({
        backend: 'electrum',
        host,
        isPrivate: false,
        name: server.name,
        port,
        protocol,
        proxy: server.proxy ?? {
          enabled: false,
          host: DEFAULT_PROXY_HOST,
          port: DEFAULT_PROXY_PORT
        },
        rpcPassword: '',
        rpcScanFromHeight: '',
        rpcUsername: '',
        rpcWalletName: ''
      })
    } else if (server.backend === 'rpc') {
      const scanFromHeight =
        server.rpcScanFromHeight !== undefined
          ? String(server.rpcScanFromHeight)
          : ''
      try {
        const u = new URL(server.url)
        setFormData((prev) => ({
          ...prev,
          backend: 'rpc',
          host: u.hostname,
          name: server.name,
          port: u.port || '',
          proxy: server.proxy ?? prev.proxy,
          rpcPassword: server.rpcCredentials?.password ?? '',
          rpcScanFromHeight: scanFromHeight,
          rpcUsername: server.rpcCredentials?.username ?? '',
          rpcWalletName: server.rpcWalletName ?? ''
        }))
      } catch {
        setFormData((prev) => ({
          ...prev,
          backend: 'rpc',
          host: '',
          name: server.name,
          port: '',
          rpcPassword: server.rpcCredentials?.password ?? '',
          rpcScanFromHeight: scanFromHeight,
          rpcUsername: server.rpcCredentials?.username ?? '',
          rpcWalletName: server.rpcWalletName ?? ''
        }))
      }
    } else {
      try {
        const u = new URL(server.url)
        setFormData((prev) => ({
          ...prev,
          backend: 'esplora',
          host: esploraHostFromUrl(u),
          name: server.name,
          port: u.port && u.port !== '443' ? u.port : '',
          proxy: server.proxy ?? prev.proxy,
          rpcPassword: '',
          rpcUsername: '',
          rpcWalletName: ''
        }))
      } catch {
        setFormData((prev) => ({
          ...prev,
          backend: 'esplora',
          host: '',
          name: server.name,
          port: '',
          rpcPassword: '',
          rpcUsername: '',
          rpcWalletName: ''
        }))
      }
    }
    setFormData((prev) => ({ ...prev, isPrivate: server.isPrivate === true }))
  }, [])

  function applyPastedUrl(urlString: string): boolean {
    const parsed = parseCustomBackendPaste(urlString)
    if (!parsed) {
      return false
    }

    if ('backend' in parsed && parsed.backend === 'electrum') {
      setFormData((prev) => ({
        ...prev,
        backend: 'electrum',
        host: parsed.host,
        port: parsed.port,
        protocol: parsed.protocol
      }))
      return true
    }

    if ('backend' in parsed && parsed.backend === 'rpc') {
      setFormData((prev) => ({
        ...prev,
        backend: 'rpc',
        host: parsed.host,
        port: parsed.port,
        rpcPassword: parsed.rpcPassword ?? prev.rpcPassword,
        rpcUsername: parsed.rpcUsername ?? prev.rpcUsername
      }))
      return true
    }

    if ('backend' in parsed && parsed.backend === 'esplora') {
      setFormData((prev) => ({
        ...prev,
        backend: 'esplora',
        host: parsed.host,
        port: parsed.port
      }))
      return true
    }

    setFormData((prev) => ({
      ...prev,
      host: parsed.host
    }))
    return true
  }

  return {
    applyPastedUrl,
    constructTrimmedUrl,
    constructUrl,
    formData,
    loadServer,
    resetForm,
    updateField,
    updatePrivateField,
    updateProxyField
  }
}
