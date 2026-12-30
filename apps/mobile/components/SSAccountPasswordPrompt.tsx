import { useState } from 'react'

import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'

type SSAccountPasswordPromptProps = {
  error: string
  /** A lockout is running: unlocking waits until it ends. */
  locked: boolean
  onCancel: () => void
  onSubmit: (password: string) => void
  reason: string
  submitting: boolean
  visible: boolean
}

function SSAccountPasswordPrompt({
  error,
  locked,
  onCancel,
  onSubmit,
  reason,
  submitting,
  visible
}: SSAccountPasswordPromptProps) {
  const [password, setPassword] = useState('')
  const canSubmit = !!password && !submitting && !locked

  function handleSubmit() {
    if (!canSubmit) {
      return
    }
    onSubmit(password)
    setPassword('')
  }

  function handleCancel() {
    setPassword('')
    onCancel()
  }

  return (
    <SSModal
      visible={visible}
      fullOpacity
      title={t('accountPassword.prompt.title')}
      onClose={handleCancel}
    >
      <SSVStack gap="md" widthFull>
        {reason ? (
          <SSText center color="muted">
            {reason}
          </SSText>
        ) : null}
        <SSTextInput
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect={false}
          autoFocus
          editable={!submitting}
          onChangeText={setPassword}
          onSubmitEditing={handleSubmit}
          placeholder={t('accountPassword.prompt.placeholder')}
          secureTextEntry
          textContentType="password"
          value={password}
        />
        {error ? (
          <SSText center style={{ color: Colors.error }}>
            {error}
          </SSText>
        ) : null}
        <SSButton
          disabled={!canSubmit}
          label={
            submitting
              ? t('accountPassword.prompt.checking')
              : t('accountPassword.prompt.unlock')
          }
          loading={submitting}
          onPress={handleSubmit}
          variant="secondary"
        />
      </SSVStack>
    </SSModal>
  )
}

export default SSAccountPasswordPrompt
