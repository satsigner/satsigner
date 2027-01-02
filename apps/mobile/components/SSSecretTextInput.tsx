import { TextInput } from 'react-native'
import type { TextInputInstance } from 'react-native'

import { useSecretInputText } from '@/hooks/useSecretInputText'

type SSSecretTextInputProps = {
  ref?: React.Ref<TextInputInstance>
} & Omit<
  React.ComponentPropsWithoutRef<typeof TextInput>,
  'autoComplete' | 'secureTextEntry' | 'textContentType'
>

function SSSecretTextInput({ value, ...props }: SSSecretTextInputProps) {
  const text = useSecretInputText(value)

  return (
    <TextInput
      {...props}
      autoComplete="off"
      secureTextEntry
      textContentType="oneTimeCode"
      value={text}
    />
  )
}

export default SSSecretTextInput
