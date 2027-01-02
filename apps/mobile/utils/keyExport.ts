import { t } from '@/locales'
import type { Account } from '@/types/models/Account'
import type { Network } from '@/types/settings/blockchain'
import { getNetworkKeyFormatName } from '@/utils/bitcoin'
import type { PubkeyExportFormat } from '@/utils/bitcoin'
import { shareFile } from '@/utils/filesystem'

function shareTextFile(basename: string, fileContent: string) {
  const date = new Date().toISOString().slice(0, -5)
  return shareFile({
    dialogTitle: t('export.file.save'),
    fileContent,
    filename: `${basename}_${date}.txt`,
    mimeType: 'text/plain'
  })
}

type ShareDescriptorFileProps = {
  accountName: Account['name']
  descriptor: string
  keyName: string
}

export function shareDescriptorFile({
  accountName,
  descriptor,
  keyName
}: ShareDescriptorFileProps) {
  return shareTextFile(`Descriptor_${accountName}_${keyName}`, descriptor)
}

type SharePublicKeyFileProps = {
  accountName: Account['name']
  format: PubkeyExportFormat
  keyIndex: number
  network: Network
  publicKey: string
}

export function sharePublicKeyFile({
  accountName,
  format,
  keyIndex,
  network,
  publicKey
}: SharePublicKeyFileProps) {
  const formatName = getNetworkKeyFormatName(format, network).toUpperCase()
  return shareTextFile(
    `PublicKey_${accountName}_Key${keyIndex + 1}_${formatName}`,
    publicKey
  )
}
