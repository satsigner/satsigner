import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { PressableStateCallbackType, TextInput } from 'react-native'

import SSHStack from '@/layouts/SSHStack'
import { Colors, Sizes, Typography } from '@/styles'
import { clampNumberText } from '@/utils/decimalInput'
import { formatNumber } from '@/utils/format'

import SSNumberInput from './SSNumberInput'
import SSText from './SSText'

type SSNumberGhostInputProps = {
  min: number
  max: number
  suffix?: string
  allowDecimal?: boolean
} & React.ComponentPropsWithoutRef<typeof TextInput>

function SSNumberGhostInput({
  min,
  max,
  suffix,
  allowDecimal = false,
  onChangeText,
  ...props
}: SSNumberGhostInputProps) {
  const [valueBeforeEdit, setValueBeforeEdit] = useState<string>()
  const isEditing = valueBeforeEdit !== undefined

  function handleChangeText(text: string) {
    onChangeText?.(
      clampNumberText(text, { fallback: valueBeforeEdit ?? '', max, min })
    )
  }

  return (
    <View>
      {isEditing ? (
        <SSNumberInput
          align="center"
          min={min}
          max={max}
          autoFocus
          allowDecimal={allowDecimal}
          alwaysTriggerOnChange
          onBlur={() => setValueBeforeEdit(undefined)}
          onChangeText={handleChangeText}
          style={{
            fontFamily: Typography.geistLight,
            fontSize: Sizes.text.fontSize['5xl'],
            height: 72
          }}
          {...props}
        />
      ) : (
        <Pressable
          onPress={() => setValueBeforeEdit(props.value ?? '')}
          style={getInputButtonStyle}
        >
          <SSHStack
            gap="xs"
            style={{ alignItems: 'baseline', justifyContent: 'center' }}
          >
            <SSText size="5xl" weight="light">
              {formatNumber(Number(props.value), allowDecimal ? 2 : 0)}
            </SSText>
            {suffix ? (
              <SSText color="muted" size="lg">
                {suffix}
              </SSText>
            ) : null}
          </SSHStack>
        </Pressable>
      )}
    </View>
  )
}

function getInputButtonStyle({ pressed }: PressableStateCallbackType) {
  return [styles.inputButtonBase, pressed && styles.inputButtonPressed]
}

const styles = StyleSheet.create({
  inputButtonBase: {
    backgroundColor: Colors.gray[950],
    borderColor: Colors.gray[400],
    borderRadius: Sizes.textInput.borderRadius,
    borderWidth: 1,
    height: 72,
    justifyContent: 'center'
  },
  inputButtonPressed: {
    backgroundColor: Colors.gray[850]
  }
})

export default SSNumberGhostInput
