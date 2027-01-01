import { StyleSheet, TextInput, View } from 'react-native'
import type { StyleProp, TextInputInstance, TextStyle } from 'react-native'

import SSVStack from '@/layouts/SSVStack'
import { Colors, Sizes, Typography } from '@/styles'
import { isAutoDimension } from '@/utils/buttonLayout'

import SSInputOutline from './SSInputOutline'
import SSSecretTextInput from './SSSecretTextInput'
import SSText from './SSText'

export type SSTextInputProps = {
  variant?: 'default' | 'outline'
  size?: 'default' | 'small'
  align?: 'center' | 'left'
  actionRight?: React.ReactNode
  status?: 'valid' | 'invalid'
  warning?: string
  error?: string
  ref?: React.Ref<TextInputInstance>
} & React.ComponentPropsWithoutRef<typeof TextInput>

function SSTextInput({
  variant = 'default',
  size = 'default',
  align = 'center',
  actionRight,
  status,
  style,
  value,
  error,
  warning,
  ref,
  ...props
}: SSTextInputProps) {
  const variantStyle =
    variant === 'default' ? styles.variantDefault : styles.variantOutline
  const sizeStyle = size === 'default' ? styles.sizeDefault : styles.sizeSmall
  const alignStyle = align === 'center' ? styles.alignCenter : styles.alignLeft
  const actionRightPadding = actionRight ? { paddingRight: 48 } : {}

  const statusStyle =
    status === 'valid'
      ? styles.statusValid
      : status === 'invalid'
        ? styles.statusInvalid
        : {}

  const textInputStyle: StyleProp<TextStyle> = [
    styles.textInputBase,
    variantStyle,
    sizeStyle,
    alignStyle,
    actionRightPadding,
    statusStyle,
    style
  ]
  const outlined = Boolean(StyleSheet.flatten(textInputStyle)?.borderWidth)

  // A multiline input that grows with its text has nothing to scroll itself,
  // so leave the drag to the parent scroll view instead of capturing it (iOS).
  const growsWithContent =
    props.multiline &&
    isAutoDimension(StyleSheet.flatten(style)?.height ?? sizeStyle.height)

  // A field that names its content type, like the app password, wants AutoFill.
  const Input =
    props.secureTextEntry && !props.textContentType
      ? SSSecretTextInput
      : TextInput

  return (
    <View style={styles.containerBase}>
      <SSVStack gap="xs">
        <View>
          <Input
            ref={ref}
            placeholderTextColor={Colors.gray[400]}
            autoCorrect={false}
            spellCheck={false}
            value={value}
            style={[textInputStyle, outlined && styles.transparentBorder]}
            scrollEnabled={!growsWithContent}
            lineBreakModeIOS={props.multiline ? undefined : 'tail'}
            {...props}
          />
          {outlined && <SSInputOutline style={textInputStyle} />}
          <View style={styles.actionRightBase}>{actionRight}</View>
        </View>
        {error && (
          <SSText size="xs" style={{ color: Colors.error, lineHeight: 12 }}>
            {error}
          </SSText>
        )}
        {warning && (
          <SSText size="xs" style={{ color: Colors.warning, lineHeight: 12 }}>
            {warning}
          </SSText>
        )}
      </SSVStack>
    </View>
  )
}

const styles = StyleSheet.create({
  actionRightBase: {
    position: 'absolute',
    right: 12,
    top: '50%',
    transform: [{ translateY: -12 }]
  },
  alignCenter: {
    paddingHorizontal: 12,
    textAlign: 'center'
  },
  alignLeft: {
    paddingHorizontal: 12,
    textAlign: 'left'
  },
  containerBase: {
    position: 'relative',
    width: '100%'
  },
  sizeDefault: {
    fontSize: Sizes.textInput.fontSize.default,
    height: Sizes.textInput.height.default
  },
  sizeSmall: {
    fontSize: Sizes.textInput.fontSize.small,
    height: Sizes.textInput.height.small
  },
  statusInvalid: {
    borderColor: Colors.error,
    borderWidth: 1
  },
  statusValid: {
    borderColor: Colors.mainGreen,
    borderWidth: 1
  },
  textInputBase: {
    borderRadius: Sizes.textInput.borderRadius,
    color: Colors.white,
    fontFamily: Typography.geistRegular,
    textAlign: 'center',
    width: '100%'
  },
  transparentBorder: { borderColor: 'transparent' },
  variantDefault: {
    backgroundColor: Colors.gray[850]
  },
  variantOutline: {
    borderColor: Colors.gray[400],
    borderWidth: 1
  }
})

export default SSTextInput
