import { hasBitcoinPrefix } from '@/utils/parse'
import { hasPayjoinParam } from '@/utils/payjoinUri'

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

function getReceiveShareDetails({
  uri,
  label,
  includeLabel,
  amountSats
}: ReceiveShareDetailsParams): ReceiveShareDetails {
  // Without the bitcoin: scheme the QR is the bare address: no amount, label
  // or payjoin travels with it.
  if (!hasBitcoinPrefix(uri)) {
    return { payjoin: false, uri }
  }
  const trimmedLabel = label?.trim()
  return {
    amountSats,
    label: includeLabel && trimmedLabel ? trimmedLabel : undefined,
    payjoin: hasPayjoinParam(uri),
    uri
  }
}

export { getReceiveShareDetails }
export type { ReceiveShareDetails }
