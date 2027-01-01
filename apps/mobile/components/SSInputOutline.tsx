import { StyleSheet, View } from 'react-native'
import type { StyleProp, TextStyle } from 'react-native'

// Yoga rounds measured text outwards. Paint the border on the wrapper's
// pixel grid instead, keeping the transparent native border for text insets.
export default function SSInputOutline({
  style
}: {
  style: StyleProp<TextStyle>
}) {
  const { borderColor, borderRadius, borderWidth } =
    StyleSheet.flatten(style) ?? {}
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { borderColor, borderRadius, borderWidth }
      ]}
    />
  )
}
