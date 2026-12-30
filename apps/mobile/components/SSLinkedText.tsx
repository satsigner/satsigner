import { StyleSheet, Text } from 'react-native'

import SSText from '@/components/SSText'
import type { SSTextProps } from '@/components/SSText'
import { Colors } from '@/styles'
import { confirmOpenExternalUrl } from '@/utils/openExternalLink'
import { parseTextLinks } from '@/utils/textLinks'

type SSLinkedTextProps = Omit<SSTextProps, 'children'> & {
  text: string
  /** When false, URLs render as plain text without press handlers (e.g. inside pressable cards). */
  linksEnabled?: boolean
}

function LinkedUrlSegment({ url }: { url: string }) {
  function handlePress() {
    confirmOpenExternalUrl(url)
  }

  return (
    <Text style={styles.link} onPress={handlePress}>
      {url}
    </Text>
  )
}

function SSLinkedText({
  text,
  linksEnabled = true,
  ...textProps
}: SSLinkedTextProps) {
  if (!linksEnabled) {
    return <SSText {...textProps}>{text}</SSText>
  }

  const segments = parseTextLinks(text)
  const hasLinks = segments.some((segment) => segment.type === 'link')

  if (!hasLinks) {
    return <SSText {...textProps}>{text}</SSText>
  }

  return (
    <SSText {...textProps}>
      {segments.map((segment, index) =>
        segment.type === 'link' ? (
          <LinkedUrlSegment key={`link-${index}`} url={segment.url} />
        ) : (
          segment.value
        )
      )}
    </SSText>
  )
}

const styles = StyleSheet.create({
  link: {
    color: Colors.gray[75],
    textDecorationLine: 'underline'
  }
})

export default SSLinkedText
