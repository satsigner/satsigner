import { StyleSheet, View } from 'react-native'

import SSHStack from '@/layouts/SSHStack'
import { Colors } from '@/styles'
import { toMnemonicColumns } from '@/utils/seed'

import SSText from './SSText'

type SSMnemonicGridProps = {
  words: string[]
}

function SSMnemonicGrid({ words }: SSMnemonicGridProps) {
  return (
    <View style={styles.grid}>
      {toMnemonicColumns(words).map((column, columnIndex) => (
        <View key={columnIndex} style={styles.column}>
          {column.map(({ position, word }) => (
            <View key={position} style={styles.wordContainer}>
              <SSHStack gap="sm" style={styles.wordInnerContainer}>
                <SSText size="sm" color="muted" style={styles.wordPosition}>
                  {position.toString().padStart(2, '0')}
                </SSText>
                <SSText size="md" style={styles.wordText}>
                  {word}
                </SSText>
              </SSHStack>
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  column: {
    flex: 1,
    maxWidth: '32%'
  },
  grid: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    width: '100%'
  },
  wordContainer: {
    height: 48,
    marginBottom: 8
  },
  wordInnerContainer: {
    alignItems: 'center',
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[800],
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    padding: 3
  },
  wordPosition: {
    lineHeight: 20,
    minWidth: 24,
    textAlign: 'center'
  },
  wordText: {
    flex: 1,
    lineHeight: 20,
    textAlign: 'left'
  }
})

export default SSMnemonicGrid
