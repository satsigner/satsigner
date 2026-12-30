import { StyleSheet } from 'react-native'

import SSText from '@/components/SSText'

type SSAuthFeedbackTextProps = {
  bold: boolean
  color: string
  text: string
}

function SSAuthFeedbackText({ bold, color, text }: SSAuthFeedbackTextProps) {
  return (
    <>
      {text.split('\n').map((line, index) => (
        <SSText
          key={index}
          uppercase
          center
          size="sm"
          weight={bold && index === 0 ? 'bold' : 'regular'}
          style={[styles.line, { color }]}
        >
          {line}
        </SSText>
      ))}
    </>
  )
}

const styles = StyleSheet.create({
  line: {
    alignSelf: 'stretch',
    lineHeight: 16,
    textAlign: 'center',
    width: '100%'
  }
})

export default SSAuthFeedbackText
