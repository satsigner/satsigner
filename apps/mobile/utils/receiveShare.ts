import { ensureBitcoinPrefix } from '@/utils/parse'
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
  const trimmedLabel = label?.trim()
  return {
    amountSats,
    label: includeLabel && trimmedLabel ? trimmedLabel : undefined,
    payjoin: hasPayjoinParam(ensureBitcoinPrefix(uri)),
    uri
  }
}

export { getReceiveShareDetails }
export type { ReceiveShareDetails }
