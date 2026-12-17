import { useState } from 'react'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { SSIconEyeOff, SSIconEyeOn } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'

export type SSPasswordInputProps = {
  autoFocus?: boolean
  belowInput?: ReactNode
  disabled?: boolean
  feedback?: ReactNode
  feedbackBold?: boolean
  feedbackColor?: string
  feedbackText?: string
  onChangeText: (value: string) => void
  onSubmit?: () => void
  placeholder?: string
  submitDisabled?: boolean
  submitLabel?: string
  submitLoading?: boolean
  value: string
}

const FEEDBACK_SLOT_MIN_HEIGHT = 48

function SSPasswordInput({
  autoFocus = false,
  belowInput,
  disabled = false,
  feedback,
  feedbackBold = false,
  feedbackColor = Colors.gray[300],
  feedbackText,
  onChangeText,
  onSubmit,
  placeholder,
  submitDisabled,
  submitLabel,
  submitLoading = false,
  value
}: SSPasswordInputProps) {
  const [revealed, setRevealed] = useState(false)

  function handleToggleReveal() {
    setRevealed((prev) => !prev)
  }

  function handleSubmit() {
    if (disabled || submitDisabled || !onSubmit) {
      return
    }
    onSubmit()
  }

  return (
    <SSVStack gap="md" itemsCenter widthFull>
      <SSTextInput
        actionRight={
          <Pressable
            accessibilityLabel={
              revealed ? t('auth.hidePassword') : t('auth.showPassword')
            }
            hitSlop={8}
            onPress={handleToggleReveal}
          >
            {revealed ? (
              <SSIconEyeOff height={20} width={20} />
            ) : (
              <SSIconEyeOn height={20} width={20} />
            )}
          </Pressable>
        }
        align="left"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        autoFocus={autoFocus}
        editable={!disabled}
        onChangeText={onChangeText}
        onSubmitEditing={handleSubmit}
        placeholder={placeholder ?? t('auth.passwordPlaceholder')}
        returnKeyType={onSubmit ? 'done' : 'default'}
        secureTextEntry={!revealed}
        textContentType="password"
        value={value}
      />
      {submitLabel && onSubmit ? (
        <SSButton
          disabled={disabled || submitDisabled}
          label={submitLabel}
          loading={submitLoading}
          onPress={handleSubmit}
          variant="secondary"
        />
      ) : null}
      {feedbackText !== undefined ? (
        <View style={styles.feedbackSlot}>
          {feedbackText
            ? feedbackText.split('\n').map((line, i) => (
                <SSText
                  key={i}
                  uppercase
                  center
                  size="sm"
                  weight={feedbackBold && i === 0 ? 'bold' : 'regular'}
                  style={[
                    styles.feedbackText,
                    { color: feedbackColor, lineHeight: 16 }
                  ]}
                >
                  {line}
                </SSText>
              ))
            : null}
        </View>
      ) : null}
      {feedback ? <View style={styles.feedbackSlot}>{feedback}</View> : null}
      {belowInput ? (
        <View style={styles.belowInputSlot}>{belowInput}</View>
      ) : null}
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  belowInputSlot: {
    alignItems: 'center',
    paddingTop: 12,
    width: '100%'
  },
  feedbackSlot: {
    alignItems: 'center',
    alignSelf: 'stretch',
    justifyContent: 'flex-start',
    minHeight: FEEDBACK_SLOT_MIN_HEIGHT,
    paddingTop: 12,
    width: '100%'
  },
  feedbackText: {
    alignSelf: 'stretch',
    textAlign: 'center',
    width: '100%'
  }
})

export default SSPasswordInput
