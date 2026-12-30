import { StyleSheet } from 'react-native'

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

/** The parent's typography, since SSText sets its own instead of inheriting it. */
type LinkedUrlSegmentProps = Pick<
  SSTextProps,
  'size' | 'style' | 'type' | 'weight'
> & { url: string }

function LinkedUrlSegment({
  size,
  style,
  type,
  url,
  weight
}: LinkedUrlSegmentProps) {
  function handlePress() {
    confirmOpenExternalUrl(url)
  }

  return (
    <SSText
      size={size}
      type={type}
      weight={weight}
      style={[style, styles.link]}
      onPress={handlePress}
    >
      {url}
    </SSText>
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
          <LinkedUrlSegment
            key={`link-${index}`}
            size={textProps.size}
            style={textProps.style}
            type={textProps.type}
            url={segment.url}
            weight={textProps.weight}
          />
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
