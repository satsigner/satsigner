import { StyleSheet, TextInput, View } from 'react-native'
import type { TextInputInstance } from 'react-native'

import { Colors, Sizes, Typography } from '@/styles'

import SSText from './SSText'

type SSWordInputProps = {
  value?: string
  invalid?: boolean
  position: number
  editable?: boolean
  index: number
  ref?: React.Ref<TextInputInstance>
} & React.ComponentPropsWithoutRef<typeof TextInput>

function SSWordInput({
  value,
  invalid,
  position,
  editable = true,
  index,
  style,
  ref,
  ...props
}: SSWordInputProps) {
  return (
    <View style={styles.containerBase}>
      <TextInput
        style={[
          styles.textInputBase,
          invalid && styles.textInputInvalid,
          style
        ]}
        value={value}
        autoFocus={index === 0}
        ref={ref}
        editable={editable}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        spellCheck={false}
        {...props}
      />
      <SSText style={styles.wordPositionLabelBase}>{position}</SSText>
    </View>
  )
}

const styles = StyleSheet.create({
  containerBase: {
    alignContent: 'center',
    height: Sizes.wordInput.height,
    justifyContent: 'flex-start',
    width: '32%'
  },
  textInputBase: {
    backgroundColor: Colors.gray[850],
    borderRadius: Sizes.wordInput.borderRadius,
    color: Colors.white,
    fontFamily: Typography.geistRegular,
    fontSize: Sizes.wordInput.fontSize,
    height: Sizes.wordInput.height,
    textAlign: 'center'
  },
  textInputInvalid: {
    borderColor: Colors.error,
    borderWidth: 2
  },
  wordPositionLabelBase: {
    color: Colors.gray[200],
    left: 5,
    lineHeight: Sizes.wordInput.lineHeight,
    position: 'absolute',
    top: 5
  }
})

export default SSWordInput
