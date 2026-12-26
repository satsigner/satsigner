import { Linking } from 'react-native'
import { toast } from 'sonner-native'

const PORT_DIGITS_REGEX = /^[0-9]+$/
const MIN_PORT = 1
const MAX_PORT = 65_535
const HTTP_PROTOCOLS = new Set(['http:', 'https:'])
const HTTPS_PROTOCOLS = new Set(['https:'])
const WSS_PROTOCOLS = new Set(['wss:'])
const API_PATH_SUFFIX_REGEX = /(?:\/api)?\/*$/

function hasUrlProtocol(url: string, protocols: ReadonlySet<string>): boolean {
  try {
    return protocols.has(new URL(url.trim()).protocol)
  } catch {
    return false
  }
}

export function isSafeHttpUrl(url: string): boolean {
  return hasUrlProtocol(url, HTTP_PROTOCOLS)
}

export function isHttpsUrl(url: string): boolean {
  return hasUrlProtocol(url, HTTPS_PROTOCOLS)
}

export function isWssUrl(url: string): boolean {
  return hasUrlProtocol(url, WSS_PROTOCOLS)
}

/** Block explorer page of a transaction, from the explorer's API address. */
export function getExplorerTxUrl(mempoolApiUrl: string, txid: string): string {
  return `${mempoolApiUrl.replace(API_PATH_SUFFIX_REGEX, '')}/tx/${txid}`
}

export async function openUrl(url: string) {
  if (!isSafeHttpUrl(url)) {
    return
  }
  try {
    await Linking.openURL(url)
  } catch {
    toast.error('Failed to open URL')
  }
}

export function isValidDomainName(host: string) {
  return /^[a-z][a-z0-9.-]*[a-z0-9]$/i.test(host)
}

export function isValidIPAddress(host: string) {
  return /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/.test(
    host
  )
}

export function isValidPort(port: string) {
  if (!PORT_DIGITS_REGEX.test(port)) {
    return false
  }
  const portNumber = Number(port)
  return portNumber >= MIN_PORT && portNumber <= MAX_PORT
}
