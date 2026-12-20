import { useRef, useState } from 'react'
import { StyleSheet } from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { Sizes } from '@/styles'
import { getLabelTextSize, getNewLabelTags } from '@/utils/label'
import { parseLabel, parseLabelTags } from '@/utils/parse'

import SSButton from './SSButton'
import SSTagInput from './SSTagInput'
import type { SSTagInputHandle } from './SSTagInput'
import SSText from './SSText'
import SSTextInput from './SSTextInput'

const LABEL_INPUT_MIN_HEIGHT = Sizes.textInput.height.default * 3

type SSLabelInputProps = {
  label: string
  onUpdateLabel: (label: string) => void
  /** Called to dismiss the editor (cancel, or save with no change). */
  onCancel: () => void
}

function stripLineBreaks(text: string) {
  return text.replaceAll(/[\r\n]+/g, '')
}

function parseEditableLabel(rawLabel: string) {
  const { label, tags } = parseLabel(rawLabel)
  return { label: stripLineBreaks(label), tags }
}

function SSLabelInput({
  label: originalLabel,
  onUpdateLabel,
  onCancel
}: SSLabelInputProps) {
  const [getTags, setTags] = useAccountsStore(
    useShallow((state) => [state.getTags, state.setTags])
  )
  const tagInputRef = useRef<SSTagInputHandle>(null)

  const [selectedTags, setSelectedTags] = useState<string[]>(
    () => parseEditableLabel(originalLabel).tags
  )
  const [tags, setLocalTags] = useState(() => getTags())
  const [label, setLabel] = useState(
    () => parseEditableLabel(originalLabel).label
  )
  const [parsedOriginalLabel, setParsedOriginalLabel] = useState(originalLabel)
  if (originalLabel !== parsedOriginalLabel) {
    const editable = parseEditableLabel(originalLabel)
    setParsedOriginalLabel(originalLabel)
    setLabel(editable.label)
    setSelectedTags(editable.tags)
  }
  const labelFontSize = Sizes.text.fontSize[getLabelTextSize(label)]

  // Tags created while editing only join the app-wide list on save, so a
  // cancelled edit leaves no trace.
  function saveLabel() {
    const newLabel = parseLabelTags(label, selectedTags)
    const savedTags = getTags()
    const newTags = getNewLabelTags(
      { labelText: label, selectedTags },
      savedTags
    )
    if (newTags.length > 0) {
      setTags([...savedTags, ...newTags])
    }
    if (newLabel !== originalLabel) {
      onUpdateLabel(newLabel)
      return
    }
    onCancel()
  }

  function onAddTag(tag: string) {
    if (!tags.includes(tag)) {
      setLocalTags([...tags, tag])
    }
    const selected = [...selectedTags, tag]
    setSelectedTags(selected)
  }

  function onDelTag(tag: string) {
    const selected = selectedTags.filter((t: string) => t !== tag)
    setSelectedTags(selected)
  }

  function handleInputEnded() {
    const matches = label.match(/#\w+/g)

    if (!matches) {
      return
    }

    const newTags: string[] = []
    const newSelectedTags: string[] = []

    for (const tag of matches.map((match) => match.replace('#', ''))) {
      if (!tags.includes(tag)) {
        newTags.push(tag)
      }
      if (!selectedTags.includes(tag)) {
        newSelectedTags.push(tag)
      }
    }

    if (newTags.length > 0) {
      setLocalTags([...tags, ...newTags])
    }

    if (newSelectedTags.length > 0) {
      setSelectedTags([...selectedTags, ...newSelectedTags])
    }

    setLabel(label.replace(/#.*/, '').trim())
  }

  function handleLabelSubmit() {
    handleInputEnded()
    tagInputRef.current?.focus()
  }

  return (
    <SSVStack style={styles.container} gap="sm">
      <SSText uppercase>{t('common.label')}</SSText>
      <SSTextInput
        align="left"
        multiline
        numberOfLines={4}
        textAlignVertical="top"
        // Multiline defaults blurOnSubmit=false (inserts newline). Force submit
        // so Return moves focus to tags; line breaks are also stripped on change.
        blurOnSubmit
        returnKeyType="next"
        value={label}
        onChangeText={(text) => setLabel(stripLineBreaks(text))}
        onBlur={handleInputEnded}
        onSubmitEditing={handleLabelSubmit}
        style={[styles.labelInput, { fontSize: labelFontSize }]}
      />
      <SSText uppercase>{t('common.tags')}</SSText>
      <SSTagInput
        ref={tagInputRef}
        tags={tags}
        selectedTags={selectedTags}
        onAdd={onAddTag}
        onRemove={onDelTag}
      />
      <SSButton
        onPress={saveLabel}
        label={t('common.save')}
        variant="secondary"
      />
      <SSButton onPress={onCancel} label={t('common.cancel')} variant="ghost" />
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 20
  },
  labelInput: {
    fontWeight: '300',
    height: LABEL_INPUT_MIN_HEIGHT,
    paddingVertical: 12
  }
})

export default SSLabelInput
