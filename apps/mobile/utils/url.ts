import { Linking } from 'react-native'
import { toast } from 'sonner-native'

import { isSafeHttpUrl } from '@/utils/markdown'

const PORT_DIGITS_REGEX = /^[0-9]+$/
const MIN_PORT = 1
const MAX_PORT = 65_535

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
