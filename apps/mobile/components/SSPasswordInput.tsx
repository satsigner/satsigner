import { useState } from 'react'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { SSIconEyeOff, SSIconEyeOn } from '@/components/icons'
import SSAuthFeedbackText from '@/components/SSAuthFeedbackText'
import SSButton from '@/components/SSButton'
import SSTextInput from '@/components/SSTextInput'
import { APP_PASSWORD_MAX_LENGTH } from '@/config/auth'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'

export type SSPasswordInputProps = {
  autoFocus?: boolean
  disabled?: boolean
  feedback?: ReactNode
  feedbackBold?: boolean
  feedbackColor?: string
  feedbackText?: string
  onChangeText: (value: string) => void
  onSubmit?: () => void
  submitDisabled?: boolean
  submitLabel?: string
  value: string
}

const FEEDBACK_SLOT_MIN_HEIGHT = 48

function SSPasswordInput({
  autoFocus = false,
  disabled = false,
  feedback,
  feedbackBold = false,
  feedbackColor = Colors.gray[300],
  feedbackText,
  onChangeText,
  onSubmit,
  submitDisabled,
  submitLabel,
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
        maxLength={APP_PASSWORD_MAX_LENGTH}
        onChangeText={onChangeText}
        onSubmitEditing={handleSubmit}
        placeholder={t('auth.passwordPlaceholder')}
        returnKeyType={onSubmit ? 'done' : 'default'}
        secureTextEntry={!revealed}
        textContentType="password"
        value={value}
      />
      {submitLabel && onSubmit ? (
        <SSButton
          disabled={disabled || submitDisabled}
          label={submitLabel}
          onPress={handleSubmit}
          variant="secondary"
        />
      ) : null}
      {feedbackText !== undefined ? (
        <View style={styles.feedbackSlot}>
          {feedbackText ? (
            <SSAuthFeedbackText
              bold={feedbackBold}
              color={feedbackColor}
              text={feedbackText}
            />
          ) : null}
        </View>
      ) : null}
      {feedback ? <View style={styles.feedbackSlot}>{feedback}</View> : null}
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  feedbackSlot: {
    alignItems: 'center',
    alignSelf: 'stretch',
    justifyContent: 'flex-start',
    minHeight: FEEDBACK_SLOT_MIN_HEIGHT,
    paddingTop: 12,
    width: '100%'
  }
})

export default SSPasswordInput
