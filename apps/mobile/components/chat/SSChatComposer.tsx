import { useState } from 'react'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'

import { SSIconPlus, SSIconX } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'

const COMPOSER_HEIGHT = 56
const ADD_BUTTON_SIZE = 40
const ADD_BUTTON_ACTIVE_OPACITY = 0.6
const ADD_BUTTON_DISABLED_OPACITY = 0.45
const ADD_BUTTON_HIT_SLOP = 8
const ADD_ICON_SIZE = 14
const CANCEL_ICON_SIZE = 12
const CANCEL_HIT_SLOP = 12
const OPTION_ACTIVE_OPACITY = 0.6

type SSChatComposerReply = {
  authorName: string
  text: string
}

type SSChatComposerSendOption = {
  id: string
  label: string
  subtitle?: string
  onPress: () => void
}

type SSChatComposerProps = {
  value: string
  onChangeText: (text: string) => void
  onSend: () => void
  placeholder: string
  sendLabel: string
  maxLength: number
  disabled?: boolean
  loading?: boolean
  replyTo?: SSChatComposerReply
  onCancelReply?: () => void
  onAddPress?: () => void
  addAccessibilityLabel?: string
  sendOptions?: SSChatComposerSendOption[]
  sendOptionsTitle?: string
}

function SendOptionRow({
  option,
  onSelect
}: {
  option: SSChatComposerSendOption
  onSelect: (option: SSChatComposerSendOption) => void
}) {
  function handlePress() {
    onSelect(option)
  }

  return (
    <SSPressable
      accessibilityRole="button"
      activeOpacity={OPTION_ACTIVE_OPACITY}
      onPress={handlePress}
      style={styles.optionRow}
    >
      <SSVStack gap="xxs">
        <SSText size="md" weight="medium">
          {option.label}
        </SSText>
        {option.subtitle ? (
          <SSText size="xs" color="muted">
            {option.subtitle}
          </SSText>
        ) : null}
      </SSVStack>
    </SSPressable>
  )
}

function SSChatComposer({
  value,
  onChangeText,
  onSend,
  placeholder,
  sendLabel,
  maxLength,
  disabled = false,
  loading = false,
  replyTo,
  onCancelReply,
  onAddPress,
  addAccessibilityLabel,
  sendOptions,
  sendOptionsTitle
}: SSChatComposerProps) {
  const [sendOptionsVisible, setSendOptionsVisible] = useState(false)
  const trimmedValue = value.trim()
  const canSend = !disabled && Boolean(trimmedValue)
  const hasSendOptions = Boolean(sendOptions && sendOptions.length > 0)

  function handleSendLongPress() {
    if (!canSend || !hasSendOptions) {
      return
    }
    setSendOptionsVisible(true)
  }

  function handleCloseSendOptions() {
    setSendOptionsVisible(false)
  }

  function handleSelectSendOption(option: SSChatComposerSendOption) {
    setSendOptionsVisible(false)
    option.onPress()
  }

  return (
    <SSVStack gap="xs" style={styles.container}>
      {replyTo ? (
        <SSHStack gap="sm" style={styles.replyBar}>
          <View style={styles.replyContent}>
            <SSText size="xs" color="muted" numberOfLines={1}>
              {t('nostrIdentity.chat.reply.replyingTo', {
                name: replyTo.authorName
              })}
            </SSText>
            <SSText size="sm" numberOfLines={1}>
              {replyTo.text}
            </SSText>
          </View>
          <Pressable
            accessibilityLabel={t('nostrIdentity.chat.reply.cancel')}
            hitSlop={CANCEL_HIT_SLOP}
            onPress={onCancelReply}
          >
            <SSIconX height={CANCEL_ICON_SIZE} width={CANCEL_ICON_SIZE} />
          </Pressable>
        </SSHStack>
      ) : null}
      <SSHStack gap="sm" style={styles.inputRow}>
        {onAddPress ? (
          <SSPressable
            accessibilityLabel={
              addAccessibilityLabel ?? t('nostrIdentity.chat.request.openMenu')
            }
            accessibilityRole="button"
            activeOpacity={ADD_BUTTON_ACTIVE_OPACITY}
            disabled={disabled}
            hitSlop={ADD_BUTTON_HIT_SLOP}
            onPress={onAddPress}
            style={[styles.addButton, disabled && styles.addButtonDisabled]}
          >
            <SSIconPlus height={ADD_ICON_SIZE} width={ADD_ICON_SIZE} />
          </SSPressable>
        ) : null}
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={Colors.gray[500]}
          multiline
          maxLength={maxLength}
        />
        <View style={styles.sendButton}>
          <SSButton
            label={sendLabel}
            onPress={onSend}
            onLongPress={hasSendOptions ? handleSendLongPress : undefined}
            disabled={!canSend}
            loading={loading}
          />
        </View>
      </SSHStack>
      {hasSendOptions && sendOptions ? (
        <SSModal
          visible={sendOptionsVisible}
          onClose={handleCloseSendOptions}
          title={sendOptionsTitle ?? t('nostrIdentity.chat.sendOptions.title')}
        >
          <SSVStack gap="sm" style={styles.optionsMenu}>
            <SSText color="muted" numberOfLines={3} center>
              {trimmedValue}
            </SSText>
            {sendOptions.map((option) => (
              <SendOptionRow
                key={option.id}
                option={option}
                onSelect={handleSelectSendOption}
              />
            ))}
          </SSVStack>
        </SSModal>
      ) : null}
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  addButton: {
    alignItems: 'center',
    backgroundColor: Colors.gray[850],
    borderColor: Colors.gray[800],
    borderRadius: ADD_BUTTON_SIZE / 2,
    borderWidth: 1,
    height: ADD_BUTTON_SIZE,
    justifyContent: 'center',
    marginBottom: (COMPOSER_HEIGHT - ADD_BUTTON_SIZE) / 2,
    width: ADD_BUTTON_SIZE
  },
  addButtonDisabled: {
    opacity: ADD_BUTTON_DISABLED_OPACITY
  },
  container: {
    paddingBottom: 16
  },
  input: {
    backgroundColor: Colors.gray[900],
    borderRadius: 8,
    color: Colors.white,
    flex: 1,
    maxHeight: COMPOSER_HEIGHT * 2,
    minHeight: COMPOSER_HEIGHT,
    paddingHorizontal: 10,
    paddingVertical: 8,
    textAlignVertical: 'top'
  },
  inputRow: {
    alignItems: 'flex-end'
  },
  optionRow: {
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[700],
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  optionsMenu: {
    alignSelf: 'stretch'
  },
  replyBar: {
    alignItems: 'center',
    backgroundColor: Colors.gray[900],
    borderLeftColor: Colors.gray[500],
    borderLeftWidth: 2,
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  replyContent: {
    flex: 1
  },
  sendButton: {
    width: '22%'
  }
})

export default SSChatComposer
export type { SSChatComposerReply, SSChatComposerSendOption }
