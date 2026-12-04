import { hasPayjoinParam } from '@/utils/payjoinUri'

const BITCOIN_URI_SCHEME = 'bitcoin:'

type ReceiveShareDetailsParams = {
  uri: string
  label?: string
  includeLabel: boolean
  amountSats?: number
}

type ReceiveShareDetails = {
  uri: string
  label?: string
  amountSats?: number
  payjoin: boolean
}

function uriAdvertisesPayjoin(uri: string) {
  const withScheme = uri.toLowerCase().startsWith(BITCOIN_URI_SCHEME)
    ? uri
    : `${BITCOIN_URI_SCHEME}${uri}`
  return hasPayjoinParam(withScheme)
}

function getReceiveShareDetails({
  uri,
  label,
  includeLabel,
  amountSats
}: ReceiveShareDetailsParams): ReceiveShareDetails {
  const trimmedLabel = label?.trim()
  return {
    amountSats,
    label: includeLabel && trimmedLabel ? trimmedLabel : undefined,
    payjoin: uriAdvertisesPayjoin(uri),
    uri
  }
}

export { getReceiveShareDetails }
export type { ReceiveShareDetails }
