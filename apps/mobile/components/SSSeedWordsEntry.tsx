import { useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { ScrollView } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'

import SSKeyboardWordSelector from '@/components/SSKeyboardWordSelector'
import SSScreenCaptureGuard from '@/components/SSScreenCaptureGuard'
import SSSeedWordsInput from '@/components/SSSeedWordsInput'

type SSSeedWordsEntryProps = Omit<
  ComponentProps<typeof SSSeedWordsInput>,
  'onWordSelectorStateChange'
> & {
  children?: ReactNode
  scrollStyle?: StyleProp<ViewStyle>
  contentStyle?: StyleProp<ViewStyle>
}

const INITIAL_WORD_SELECTOR_STATE = {
  onWordSelected: () => {
    // noop
  },
  visible: false,
  wordStart: ''
}

// Scrollable seed words input with the keyboard word-suggestion bar wired up.
// `children` render above the input (e.g. a title and hint).
function SSSeedWordsEntry({
  children,
  scrollStyle,
  contentStyle,
  ...inputProps
}: SSSeedWordsEntryProps) {
  const [wordSelectorState, setWordSelectorState] = useState(
    INITIAL_WORD_SELECTOR_STATE
  )

  function handleWordSelectorStateChange(
    next: typeof INITIAL_WORD_SELECTOR_STATE
  ) {
    setWordSelectorState(next.visible ? next : INITIAL_WORD_SELECTOR_STATE)
  }

  return (
    <>
      <SSScreenCaptureGuard />
      <ScrollView
        style={scrollStyle}
        contentContainerStyle={contentStyle}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {children}
        <SSSeedWordsInput
          {...inputProps}
          onWordSelectorStateChange={handleWordSelectorStateChange}
        />
      </ScrollView>
      <SSKeyboardWordSelector
        visible={wordSelectorState.visible}
        wordStart={wordSelectorState.wordStart}
        wordListName={inputProps.wordListName}
        onWordSelected={wordSelectorState.onWordSelected}
      />
    </>
  )
}

export default SSSeedWordsEntry
