import { useNavigation, usePreventRemove } from 'expo-router'
import { useIsFocused } from 'expo-router/react-navigation'
import { useState } from 'react'
import { Platform } from 'react-native'

// iOS offers to save the text of a secure field in the Passwords app when its
// screen goes away, whatever its content type is. It stays quiet if the field is
// empty by then, so hide the text first and only leave the screen after that.
export function useSecretInputText(text: string | undefined) {
  const navigation = useNavigation()
  const isFocused = useIsFocused()
  const [isLeaving, setIsLeaving] = useState(false)
  const isShown = Platform.OS !== 'ios' || (isFocused && !isLeaving)

  usePreventRemove(
    Platform.OS === 'ios' && isShown && Boolean(text),
    ({ repeat }) => {
      setIsLeaving(true)
      setTimeout(() => {
        // Two secret fields on one screen both get here, but only one may leave
        if (navigation.isFocused()) {
          repeat()
        }
      })
    }
  )

  return isShown ? text : ''
}
