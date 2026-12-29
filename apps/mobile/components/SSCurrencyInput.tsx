import { useState } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'
import type { TextInputInstance } from 'react-native'

import { Colors, Sizes, Typography } from '@/styles'
import { replaceTypedComma } from '@/utils/decimalInput'

const formatNumberWithCommas = (numStr: string, decimal: number) => {
  let rawText = ''
  if (numStr.includes('e')) {
    const [baseStr, exponentStr] = numStr.split('e')
    const exponent = Number.parseInt(exponentStr, 10)

    const [integerPart, rawFractional] = baseStr.split('.')
    let fractionalPart = rawFractional ?? ''

    if (exponent > 0) {
      fractionalPart = fractionalPart.padEnd(exponent, '0')
      const combined = integerPart + fractionalPart
      rawText = combined + '0'.repeat(exponent - fractionalPart.length)
    } else {
      const zeros = Math.abs(exponent) - 1
      rawText = `0.${'0'.repeat(zeros)}${integerPart}${fractionalPart}`
    }
  } else {
    rawText = numStr
  }

  rawText = rawText.replaceAll(/[^\d.]/g, '')

  if (rawText.includes('.')) {
    let [integerPart, decimalPart] = rawText.split('.')
    integerPart = integerPart.replace(/^0+/, '') || '0'
    decimalPart = decimalPart.slice(0, decimal)
    const formattedInt = integerPart.replaceAll(/\B(?=(\d{3})+(?!\d))/g, ',')
    return `${formattedInt}.${decimalPart}`
  }

  const cleanNum = rawText.replace(/^0+/, '') || '0'
  return cleanNum.replaceAll(/\B(?=(\d{3})+(?!\d))/g, ',')
}

type SSCurrencyInputProps = {
  decimal?: number
  variant?: 'default' | 'outline'
  size?: 'default' | 'small' | 'large'
  align?: 'center' | 'left'
  actionRight?: React.ReactNode
  onChangeValue: (value: number) => void
  ref?: React.Ref<TextInputInstance>
} & React.ComponentPropsWithoutRef<typeof TextInput>

function SSCurrencyInput({
  decimal = 8,
  variant = 'default',
  size = 'default',
  align = 'left',
  actionRight,
  value,
  onChangeValue,
  style,
  ref,
  ...props
}: SSCurrencyInputProps) {
  const [localValue, setLocalValue] = useState(() =>
    formatNumberWithCommas(value?.replaceAll(',', '') || '0', decimal)
  )
  const [prevValue, setPrevValue] = useState(value)

  if (value !== prevValue && value !== undefined) {
    setPrevValue(value)
    const formatted =
      formatNumberWithCommas(value.replaceAll(',', ''), decimal) || ''
    if (formatted !== localValue) {
      setLocalValue(formatted)
    }
  }

  function handleTextChange(text: string) {
    if (text === '') {
      setLocalValue('0')
      if (onChangeValue) {
        onChangeValue(0)
      }
      return
    }

    const typedText = decimal > 0 ? replaceTypedComma(text, localValue) : text
    const rawValue = typedText.replaceAll(',', '')
    if (/^(\d*\.?\d*)$/.test(rawValue)) {
      const formattedValue = formatNumberWithCommas(rawValue, decimal)
      setLocalValue(formattedValue)

      if (onChangeValue) {
        const cleanNum = formattedValue.replaceAll(',', '')
        onChangeValue(Number.parseFloat(cleanNum))
      }
    }
  }

  const variantStyle =
    variant === 'default' ? styles.variantDefault : styles.variantOutline
  const sizeStyle =
    size === 'default'
      ? styles.sizeDefault
      : size === 'small'
        ? styles.sizeSmall
        : styles.sizeLarge
  const alignStyle = align === 'center' ? styles.alignCenter : styles.alignLeft
  const textInputStyle = [
    styles.textInputBase,
    variantStyle,
    sizeStyle,
    alignStyle,
    style
  ]

  return (
    <View style={styles.containerBase}>
      <TextInput
        ref={ref}
        value={localValue}
        onChangeText={handleTextChange}
        keyboardType="numeric"
        placeholderTextColor={Colors.gray[400]}
        textAlignVertical="center"
        style={textInputStyle}
        {...props}
      />
      <View style={styles.actionRightBase}>{actionRight}</View>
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
  borderInvalid: {
    borderColor: Colors.error,
    borderWidth: 2
  },
  containerBase: {
    position: 'relative',
    width: '100%'
  },
  sizeDefault: {
    fontSize: Sizes.textInput.fontSize.default,
    height: Sizes.textInput.height.default
  },
  sizeLarge: {
    fontSize: Sizes.textInput.fontSize.large,
    height: Sizes.textInput.height.large
  },
  sizeSmall: {
    fontSize: Sizes.textInput.fontSize.small,
    height: Sizes.textInput.height.small
  },
  textInputBase: {
    borderRadius: Sizes.textInput.borderRadius,
    color: Colors.white,
    fontFamily: Typography.geistRegular,
    textAlign: 'center',
    width: '100%'
  },
  variantDefault: {
    backgroundColor: Colors.gray[850]
  },
  variantOutline: {
    borderColor: Colors.gray[400],
    borderWidth: 1
  }
})

export default SSCurrencyInput
