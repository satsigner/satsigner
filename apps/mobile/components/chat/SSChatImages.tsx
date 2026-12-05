import { useQuery } from '@tanstack/react-query'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import SSNoteInlineImages from '@/components/SSNoteInlineImages'
import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors } from '@/styles'
import { fetchAndDecryptChatImage } from '@/utils/nostrChatImages'
import type {
  ChatImageAttachment,
  EncryptedChatImage
} from '@/utils/nostrChatImages'

type SSChatEncryptedImageProps = {
  file: EncryptedChatImage
}

function SSChatEncryptedImage({ file }: SSChatEncryptedImageProps) {
  const {
    data: uri,
    isError,
    isPending
  } = useQuery({
    queryFn: () => fetchAndDecryptChatImage(file),
    queryKey: ['nostrChatEncryptedImage', file.url, file.x ?? ''],
    retry: 1,
    staleTime: Number.POSITIVE_INFINITY
  })

  if (uri) {
    return <SSNoteInlineImages uris={[uri]} style={styles.inlineWrap} />
  }

  return (
    <View style={styles.placeholder}>
      {isPending ? (
        <ActivityIndicator size="small" color={Colors.gray[400]} />
      ) : isError ? (
        <SSText size="xs" color="muted">
          {t('nostrIdentity.chat.imageLoadFailed')}
        </SSText>
      ) : null}
    </View>
  )
}

type SSChatImagesProps = {
  images: ChatImageAttachment[]
  privacyMode?: boolean
}

/**
 * Renders image attachments inside a chat message: plain HTTP(S) URLs,
 * base64 `data:image/...` URIs, and NIP-17 kind 15 encrypted images.
 * Hidden in privacy mode (matching feed notes).
 */
function SSChatImages({ images, privacyMode = false }: SSChatImagesProps) {
  if (images.length === 0 || privacyMode) {
    return null
  }
  const plainUris = images
    .filter((item): item is { kind: 'uri'; uri: string } => item.kind === 'uri')
    .map((item) => item.uri)
  const encryptedFiles = images.filter(
    (item): item is { kind: 'encrypted'; file: EncryptedChatImage } =>
      item.kind === 'encrypted'
  )

  return (
    <>
      {plainUris.length > 0 ? (
        <SSNoteInlineImages uris={plainUris} style={styles.inlineWrap} />
      ) : null}
      {encryptedFiles.map((item) => (
        <SSChatEncryptedImage
          key={`${item.file.url}:${item.file.x ?? ''}`}
          file={item.file}
        />
      ))}
    </>
  )
}

const styles = StyleSheet.create({
  inlineWrap: {
    marginTop: 4
  },
  placeholder: {
    alignItems: 'center',
    backgroundColor: Colors.gray[850],
    borderRadius: 3,
    justifyContent: 'center',
    marginTop: 4,
    minHeight: 120,
    width: '100%'
  }
})

export default SSChatImages
