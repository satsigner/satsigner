import { UNDECODABLE_OUTPUT_ADDRESS_PREFIX } from '@/constants/transaction'
import type { Transaction } from '@/types/models/Transaction'
import { isChangeOutputAddress, normalizeAddressSet } from '@/utils/address'
import { classifyChartOutputs } from '@/utils/stonewall'

export type SendOutputItem = {
  address: string
  amount: number
  isSelfSend: boolean
  label: string
  voutIndex: number
}

type ClassifiedOutput = SendOutputItem & {
  isChange: boolean
  isFakeMix: boolean
}

export function getSendOutputs(
  vout: Transaction['vout'],
  ownAddresses: Set<string>,
  internalAddresses: Set<string>
): SendOutputItem[] {
  if (vout.length === 0) {
    return []
  }

  const normalizedOwnAddresses = normalizeAddressSet(ownAddresses)
  const normalizedInternalAddresses = normalizeAddressSet(internalAddresses)
  const outputFlags = classifyChartOutputs(
    vout.map((output, index) => ({
      kind: output.kind,
      label: output.label ?? '',
      localId: `output-${index}`,
      to: output.address?.trim() ?? '',
      value: output.value
    })),
    normalizedOwnAddresses,
    { isWalletSend: true }
  )

  const classified: ClassifiedOutput[] = []

  for (const [index, output] of vout.entries()) {
    const address = output.address?.trim() ?? ''
    if (!address || address.startsWith(UNDECODABLE_OUTPUT_ADDRESS_PREFIX)) {
      continue
    }

    const flags = outputFlags[index] ?? {
      isChange: false,
      isFakeMix: false,
      isReceive: false,
      isSelfSend: false
    }
    const isChange =
      !flags.isFakeMix &&
      (flags.isChange ||
        isChangeOutputAddress(address, normalizedInternalAddresses))
    const isSelfSend = !isChange && !flags.isFakeMix && flags.isSelfSend

    classified.push({
      address,
      amount: output.value,
      isChange,
      isFakeMix: flags.isFakeMix,
      isSelfSend,
      label: output.label?.trim() ?? '',
      voutIndex: index
    })
  }

  const recipients = classified.filter(
    (output) => !output.isChange && !output.isFakeMix
  )
  const selected = recipients.length > 0 ? recipients : classified

  return selected.map(({ address, amount, isSelfSend, label, voutIndex }) => ({
    address,
    amount,
    isSelfSend,
    label,
    voutIndex
  }))
}
