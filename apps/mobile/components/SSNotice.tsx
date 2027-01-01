import { StyleSheet, View } from 'react-native'

import SSIconTime from '@/components/icons/SSIconTime'
import SSIconWarning from '@/components/icons/SSIconWarning'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { Colors, Sizes } from '@/styles'

const ICON_SIZE = 18

type SSNoticeProps = {
  message: string
  variant?: 'warning' | 'pending'
  header?: React.ReactNode
  trailing?: React.ReactNode
}

export default function SSNotice({
  message,
  variant = 'warning',
  header,
  trailing
}: SSNoticeProps) {
  const warning = variant === 'warning'
  return (
    <SSHStack gap="sm" style={styles.container}>
      <View style={styles.icon}>
        {warning ? (
          <SSIconWarning
            width={ICON_SIZE}
            height={ICON_SIZE}
            stroke={Colors.warning}
          />
        ) : (
          <SSIconTime
            width={ICON_SIZE}
            height={ICON_SIZE}
            color={Colors.gray[100]}
          />
        )}
      </View>
      <SSVStack gap="xs" style={styles.content}>
        {header}
        <SSText size="xs" style={!warning && styles.secondary}>
          {message}
        </SSText>
      </SSVStack>
      {trailing}
    </SSHStack>
  )
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'stretch',
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[800],
    borderRadius: Sizes.panel.borderRadius,
    borderWidth: Sizes.panel.borderWidth,
    padding: 12
  },
  content: { flex: 1 },
  icon: { alignSelf: 'flex-start' },
  secondary: { color: Colors.gray[75] }
})
